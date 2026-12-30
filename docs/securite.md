# Sécurité et limites

- Un seul appareil enregistré, avec un code affiché au démarrage. Pour en changer : supprimer `data/passkeys.json`.
- Session de 10 minutes, cookie HttpOnly et SameSite=Strict, origine vérifiée.
- Identifiants Fiat dans le trousseau du Mac, jamais dans le dépôt.
- La carte est chargée depuis tiles.openfreemap.org : ce service voit quelle zone l'iPhone affiche, donc à peu près où est la voiture.
- Le serveur envoie à Open-Meteo la position arrondie (environ 1 km) pour la température extérieure.
- La position exacte est envoyée au géocodage de l'IGN (data.geopf.fr) pour afficher l'adresse.
- La « cible 22 °C » n'est pas envoyée à la voiture : la 500e testée n'accepte pas de température à distance. Régler la clim sur AUTO 22 °C dans la voiture (effet à vérifier). Le seuil de 22 °C ne change que l'affichage.
- L'état affiché (portes, coffre, prise) est le dernier connu de Fiat et peut dater.
- N'exposer le serveur que sur Meshnet : ne pas ouvrir de port sur la box.
- L'accès aux serveurs Fiat n'est pas officiel : il peut cesser de fonctionner ou entraîner un blocage du compte.
- Un abonnement aux services connectés Fiat est nécessaire.
- Le chauffage n'allume pas les phares par une commande ; les boutons « phares » et « klaxon » le font volontairement.
- Déverrouillage, ouverture du coffre et démarrage à distance exigent une nouvelle validation Face ID.
- L'effacement des données personnelles de la voiture n'est volontairement pas proposé.
- « Arrêter » coupe toujours les relances ; si l'envoi à la voiture échoue, vérifier la voiture.
