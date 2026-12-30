"""Catalogue des commandes et informations proposées, au-delà du chauffage.

Volontairement absent : ROCLRPERSDATA (efface les données personnelles de la voiture).
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Action:
    label: str
    group: str
    command: str  # nom de la constante dans py_uconnect.command
    sensitive: bool = False  # exige une nouvelle validation Face ID


ACTIONS = {
    "lock": Action("Verrouiller", "Accès", "COMMAND_DOORS_LOCK"),
    "unlock": Action("Déverrouiller", "Accès", "COMMAND_DOORS_UNLOCK", True),
    "trunk_lock": Action("Verrouiller le coffre", "Accès", "COMMAND_TRUNK_LOCK"),
    "trunk_unlock": Action("Ouvrir le coffre", "Accès", "COMMAND_TRUNK_UNLOCK", True),
    "liftgate_lock": Action("Verrouiller le hayon", "Accès", "COMMAND_LIFTGATE_LOCK"),
    "liftgate_unlock": Action("Ouvrir le hayon", "Accès", "COMMAND_LIFTGATE_UNLOCK", True),
    "lights": Action("Allumer les phares", "Retrouver la voiture", "COMMAND_LIGHTS"),
    "horn": Action("Klaxon et phares", "Retrouver la voiture", "COMMAND_LIGHTS_HORN"),
    "locate": Action("Actualiser la position", "Retrouver la voiture", "COMMAND_REFRESH_LOCATION"),
    "locate_b": Action("Actualiser la position (variante)", "Retrouver la voiture", "COMMAND_REFRESH_LOCATION_B"),
    "charge": Action("Charger maintenant", "Recharge", "COMMAND_CHARGE"),
    "deep_refresh": Action("Actualiser la batterie", "Recharge", "COMMAND_DEEP_REFRESH"),
    "hvac_off": Action("Arrêter la climatisation réglée", "Climatisation", "COMMAND_HVAC_OFF"),
    "comfort_on": Action("Confort : marche", "Climatisation", "COMMAND_COMFORT_ON"),
    "comfort_off": Action("Confort : arrêt", "Climatisation", "COMMAND_COMFORT_OFF"),
    "ventilation": Action("Ventilation de l'habitacle", "Climatisation", "COMMAND_CABIN_VENTILATION"),
    "engine_on": Action("Démarrage à distance", "Moteur", "COMMAND_ENGINE_ON", True),
    "engine_off": Action("Arrêt à distance", "Moteur", "COMMAND_ENGINE_OFF"),
}

# Lecture seule : identifiant -> (libellé, méthode de py_uconnect.api.API)
REPORTS = {
    "vehicle": ("Fiche véhicule complète", None),
    "health": ("État de santé", "get_vehicle_health_report"),
    "recalls": ("Rappels constructeur", "get_recalls"),
    "maintenance": ("Entretiens", "get_maintenance_history"),
    "last_trip": ("Dernier trajet", "get_last_trip"),
    "subscription": ("Abonnement", "get_vehicle_subscription"),
    "notifications": ("Notifications", "get_vehicle_notifications"),
    "trips": ("Trajets", "get_trips"),
    "eco": ("Éco-conduite", "get_eco_coaching_last_trip"),
    "eco_tips": ("Conseils d'éco-conduite", "get_eco_coaching_suggestions"),
    "equipment": ("Équipements", "get_vehicle_equipment"),
    "preferences": ("Préférences", "get_vehicle_preferences"),
    "climate": ("Réglages de climatisation", "get_remote_climate_configuration"),
    "drive_alerts": ("Alertes de conduite", "get_drive_alerts"),
    "theft_alarm": ("Alarme antivol", "get_theft_alarm_status"),
    "stolen": ("Déclaration de vol", "get_stolen_vehicle_status"),
    "location": ("Position", "get_vehicle_location"),
    "remote": ("Portes et vitres", "get_remote_status"),
}
