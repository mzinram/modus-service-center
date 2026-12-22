/// <summary>
/// Schickt eine Frage an den Copilot-Studio-Agenten und gibt die ganze Antwort als JSON zurück.
/// Ablauf wie im Microsoft 365 Agents SDK: Adressen abfragen, Gespräch beginnen, Nachricht senden.
/// Fehler des Agenten kommen als Feld "status" zurück, damit die App sie verständlich anzeigen kann.
/// </summary>
public class Script : ScriptBase
{
    private const string Agent = "cr8cf_modusserviceagent_jkhw3N";
    private const string Host = "66b5f2afc71fe8dfa92c7efc82da8e.46.environment.api.powerplatform.com";

    public override async Task<HttpResponseMessage> ExecuteAsync()
    {
        var input = JObject.Parse(await this.Context.Request.Content.ReadAsStringAsync().ConfigureAwait(false));
        var message = (string)input["message"];
        var talk = (string)input["conversationId"];
        if (string.IsNullOrWhiteSpace(message)) return Failed("input", 400, "message fehlt");

        // 1. Adressen des Agenten
        JObject urls;
        using (var r = await Send(HttpMethod.Get, "https://" + Host + "/copilotstudio/agents/" + Agent + "/conversation-endpoints", null, "application/json").ConfigureAwait(false))
        {
            var body = await r.Content.ReadAsStringAsync().ConfigureAwait(false);
            if (!r.IsSuccessStatusCode) return Failed("discovery", (int)r.StatusCode, body);
            try { urls = JObject.Parse(body); } catch (JsonException) { return Failed("discovery", 502, body); }
        }
        var create = (string)urls["createConversation"];
        var turn = (string)urls["executeTurn"];
        if (!IsTrusted(create) || !IsTrusted(turn) || !turn.Contains("{conversationId}")) return Failed("discovery", 502, "Unerwartete Adresse");

        // 2. Neues Gespräch, falls keines fortgesetzt wird
        if (string.IsNullOrWhiteSpace(talk))
        {
            var start = new JObject { ["emitStartConversationEvent"] = false, ["locale"] = "de-DE" };
            using (var r = await Send(HttpMethod.Post, create, start, "text/event-stream").ConfigureAwait(false))
            {
                if (!r.IsSuccessStatusCode) return Failed("start", (int)r.StatusCode, await r.Content.ReadAsStringAsync().ConfigureAwait(false));
                IEnumerable<string> ids;
                if (r.Headers.TryGetValues("x-ms-conversationid", out ids)) talk = ids.FirstOrDefault();
                if (string.IsNullOrWhiteSpace(talk))
                    talk = (await ReadActivities(r).ConfigureAwait(false)).Select(a => (string)a.SelectToken("conversation.id")).FirstOrDefault(x => !string.IsNullOrWhiteSpace(x));
            }
            if (string.IsNullOrWhiteSpace(talk)) return Failed("start", 502, "Keine Gesprächs-ID erhalten");
        }

        // 3. Frage stellen
        var request = new JObject
        {
            ["activity"] = new JObject { ["type"] = "message", ["text"] = message, ["locale"] = "de-DE", ["conversation"] = new JObject { ["id"] = talk } },
            ["conversationId"] = talk,
        };
        using (var r = await Send(HttpMethod.Post, turn.Replace("{conversationId}", Uri.EscapeDataString(talk)), request, "text/event-stream").ConfigureAwait(false))
        {
            if (!r.IsSuccessStatusCode) return Failed("ask", (int)r.StatusCode, await r.Content.ReadAsStringAsync().ConfigureAwait(false));
            var activities = await ReadActivities(r).ConfigureAwait(false);
            var messages = activities.Where(a => (string)a["type"] == "message").ToList();
            var texts = messages.Select(a => ((string)a["text"] ?? "").Trim()).Where(t => t.Length > 0).ToList();
            var actions = messages.Select(a => a.SelectToken("suggestedActions.actions") as JArray).LastOrDefault(x => x != null);
            return Json(new JObject
            {
                ["status"] = 200,
                ["text"] = string.Join("\n\n", texts),
                ["conversationId"] = talk,
                ["suggestions"] = new JArray((actions ?? new JArray()).Select(x => (string)x["title"]).Where(t => !string.IsNullOrWhiteSpace(t))),
                ["hasCards"] = messages.Any(a => a["attachments"] is JArray && ((JArray)a["attachments"]).Count > 0),
            });
        }
    }

    /// <summary>Das Anmeldetoken geht nur an die eigene Umgebung.</summary>
    private static bool IsTrusted(string url)
    {
        Uri u;
        return url != null && Uri.TryCreate(url.Replace("{conversationId}", "x"), UriKind.Absolute, out u)
            && u.Scheme == "https" && u.IsDefaultPort && u.UserInfo.Length == 0 && string.Equals(u.Host, Host, StringComparison.OrdinalIgnoreCase);
    }

    private Task<HttpResponseMessage> Send(HttpMethod method, string url, JObject body, string accept)
    {
        var m = new HttpRequestMessage(method, url);
        m.Headers.Authorization = this.Context.Request.Headers.Authorization;
        m.Headers.TryAddWithoutValidation("Accept", accept);
        if (body != null) m.Content = CreateJsonContent(body.ToString(Newtonsoft.Json.Formatting.None));
        return this.Context.SendAsync(m, this.CancellationToken);
    }

    /// <summary>Liest den Ereignisstrom, bis der Agent das Ende meldet.</summary>
    private static async Task<List<JObject>> ReadActivities(HttpResponseMessage response)
    {
        var list = new List<JObject>();
        var data = new StringBuilder();
        var name = "";
        using (var reader = new StreamReader(await response.Content.ReadAsStreamAsync().ConfigureAwait(false), Encoding.UTF8))
        {
            while (true)
            {
                var line = await reader.ReadLineAsync().ConfigureAwait(false);
                if (string.IsNullOrEmpty(line))
                {
                    if (name == "end") break;
                    if (name == "activity" && data.Length > 0)
                    {
                        try { list.Add(JObject.Parse(data.ToString())); } catch (JsonException) { }
                    }
                    name = "";
                    data.Clear();
                    if (line == null) break;
                }
                else if (line.StartsWith("event:", StringComparison.Ordinal)) name = line.Substring(6).Trim();
                else if (line.StartsWith("data:", StringComparison.Ordinal)) data.Append(line.Substring(5)).Append('\n');
            }
        }
        return list;
    }

    private static HttpResponseMessage Failed(string step, int status, string detail)
    {
        detail = detail ?? "";
        return Json(new JObject { ["status"] = status, ["step"] = step, ["detail"] = detail.Length > 500 ? detail.Substring(0, 500) : detail });
    }

    private static HttpResponseMessage Json(JObject o)
    {
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = CreateJsonContent(o.ToString(Newtonsoft.Json.Formatting.None)) };
    }
}
