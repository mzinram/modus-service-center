/*!
 * Copyright (C) Microsoft Corporation. All rights reserved.
 * This file is auto-generated. Do not modify it manually.
 * Changes to this file may be overwritten.
 */

export const dataSourcesInfo = {
  "accounts": {
    "tableId": "",
    "version": "",
    "primaryKey": "accountid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "activitypointers": {
    "tableId": "",
    "version": "",
    "primaryKey": "activityid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "annotations": {
    "tableId": "",
    "version": "",
    "primaryKey": "annotationid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "bookableresourcebookingheaders": {
    "tableId": "",
    "version": "",
    "primaryKey": "bookableresourcebookingheaderid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "bookableresourcebookings": {
    "tableId": "",
    "version": "",
    "primaryKey": "bookableresourcebookingid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "bookableresourcegroups": {
    "tableId": "",
    "version": "",
    "primaryKey": "bookableresourcegroupid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "bookableresources": {
    "tableId": "",
    "version": "",
    "primaryKey": "bookableresourceid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "bookingstatuses": {
    "tableId": "",
    "version": "",
    "primaryKey": "bookingstatusid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "closeincident": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "CloseIncident": {
        "path": "/api/data/v9.2/CloseIncident",
        "method": "POST",
        "parameters": [
          {
            "name": "IncidentResolution",
            "in": "body",
            "required": true,
            "type": "object"
          },
          {
            "name": "Status",
            "in": "body",
            "required": true,
            "type": "number"
          }
        ],
        "responseInfo": {
          "204": {
            "type": "void"
          }
        }
      }
    }
  },
  "contacts": {
    "tableId": "",
    "version": "",
    "primaryKey": "contactid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "emails": {
    "tableId": "",
    "version": "",
    "primaryKey": "activityid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "environmentvariabledefinitions": {
    "tableId": "",
    "version": "",
    "primaryKey": "environmentvariabledefinitionid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "environmentvariablevalues": {
    "tableId": "",
    "version": "",
    "primaryKey": "environmentvariablevalueid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "incidentresolutions": {
    "tableId": "",
    "version": "",
    "primaryKey": "activityid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "incidents": {
    "tableId": "",
    "version": "",
    "primaryKey": "incidentid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "knowledgearticleincidents": {
    "tableId": "",
    "version": "",
    "primaryKey": "knowledgearticleincidentid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "knowledgearticles": {
    "tableId": "",
    "version": "",
    "primaryKey": "knowledgearticleid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "languagelocale": {
    "tableId": "",
    "version": "",
    "primaryKey": "languagelocaleid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "m365_salesprojekts": {
    "tableId": "",
    "version": "",
    "primaryKey": "m365_salesprojektid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "mc_cl_items": {
    "tableId": "",
    "version": "",
    "primaryKey": "mc_cl_itemid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "mc_cls": {
    "tableId": "",
    "version": "",
    "primaryKey": "mc_clid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "modus_taetigkeitsabhaengigkeits": {
    "tableId": "",
    "version": "",
    "primaryKey": "modus_taetigkeitsabhaengigkeitid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "modus_tours": {
    "tableId": "",
    "version": "",
    "primaryKey": "modus_tourid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "modus_tourstopps": {
    "tableId": "",
    "version": "",
    "primaryKey": "modus_tourstoppid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "msdyn_actuals": {
    "tableId": "",
    "version": "",
    "primaryKey": "msdyn_actualid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "msdyn_bpf_989e9b1857e24af18787d5143b67523bs": {
    "tableId": "",
    "version": "",
    "primaryKey": "businessprocessflowinstanceid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "msdyn_customerassets": {
    "tableId": "",
    "version": "",
    "primaryKey": "msdyn_customerassetid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "msdyn_incidenttype_requirementgroups": {
    "tableId": "",
    "version": "",
    "primaryKey": "msdyn_incidenttype_requirementgroupid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "msdyn_incidenttypes": {
    "tableId": "",
    "version": "",
    "primaryKey": "msdyn_incidenttypeid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "msdyn_ocliveworkitems": {
    "tableId": "",
    "version": "",
    "primaryKey": "activityid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "msdyn_priorities": {
    "tableId": "",
    "version": "",
    "primaryKey": "msdyn_priorityid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "msdyn_requirementstatuses": {
    "tableId": "",
    "version": "",
    "primaryKey": "msdyn_requirementstatusid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "msdyn_resourcerequirements": {
    "tableId": "",
    "version": "",
    "primaryKey": "msdyn_resourcerequirementid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "msdyn_taxcodes": {
    "tableId": "",
    "version": "",
    "primaryKey": "msdyn_taxcodeid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "msdyn_timeentries": {
    "tableId": "",
    "version": "",
    "primaryKey": "msdyn_timeentryid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "msdyn_timeoffrequests": {
    "tableId": "",
    "version": "",
    "primaryKey": "msdyn_timeoffrequestid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "msdyn_workorders": {
    "tableId": "",
    "version": "",
    "primaryKey": "msdyn_workorderid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "msdyn_workordertypes": {
    "tableId": "",
    "version": "",
    "primaryKey": "msdyn_workordertypeid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "phonecalls": {
    "tableId": "",
    "version": "",
    "primaryKey": "activityid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "phonetocaseprocesses": {
    "tableId": "",
    "version": "",
    "primaryKey": "businessprocessflowinstanceid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "pricelevels": {
    "tableId": "",
    "version": "",
    "primaryKey": "pricelevelid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "processstages": {
    "tableId": "",
    "version": "",
    "primaryKey": "processstageid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "serviceappointments": {
    "tableId": "",
    "version": "",
    "primaryKey": "activityid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "services": {
    "tableId": "",
    "version": "",
    "primaryKey": "serviceid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "slakpiinstances": {
    "tableId": "",
    "version": "",
    "primaryKey": "slakpiinstanceid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "systemusers": {
    "tableId": "",
    "version": "",
    "primaryKey": "systemuserid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "tasks": {
    "tableId": "",
    "version": "",
    "primaryKey": "activityid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "teams": {
    "tableId": "",
    "version": "",
    "primaryKey": "teamid",
    "dataSourceType": "Dataverse",
    "apis": {}
  }
};
