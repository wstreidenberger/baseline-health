# Play Store listing (Français)

Status: maschinell übersetzt aus listing-en.md (03.11.2026, Version 1.2). Nicht von Muttersprachlern geprüft; vor der Veröffentlichung gegenlesen lassen. Fachbegriffe nach src/i18n/glossar.md, Anrede wie in der App. Limits: Titel 30, Kurzbeschreibung 80, Beschreibung 4000 (`node store/check-listings.mjs`). Regeln: Wellness und Information, keine Diagnose-, Heil- oder Therapieversprechen; Aniva nur als gekennzeichneter Empfehlungslink.

## Title
Baseline : Longévité et santé

## Short description
Analyses, sport, sommeil, longévité : en local, ta propre IA, rapport médecin

## Full description
Baseline est ton journal de santé personnel pour le biohacking et la longévité : analyses de sang, entraînement, sommeil, alimentation, compléments, bien-être et mesures au même endroit. Par défaut, tes données restent sur ton appareil : pas de compte, pas de publicité, pas de suivi.

COMMENCE PAR LE BILAN BASELINE

Le bilan Baseline te guide à travers tes valeurs de départ : profil, un panel de départ d'analyses de sang, tests de forme (estimation de la VO2max, force de préhension, test assis-debout, équilibre sur une jambe), mesures corporelles et un premier programme d'entraînement.

CE QUE FAIT BASELINE

Analyses de sang : enregistre les comptes rendus de laboratoire, suis chaque marqueur dans le temps, plages de référence, conversion d'unités, âge biologique.
Entraînement : programmes avec rotation, séries, minuteur de repos, records, mouvements animés avec carte du corps.
Sommeil et récupération : phases de sommeil, fréquence cardiaque au repos, VFC, zones de fréquence cardiaque, score de récupération issu de ton wearable.
Longévité : VO2max comparée à un tableau de référence publié, force de préhension, composition corporelle, courbe de glycémie quotidienne de ton CGM avec indicateurs.
Prises et injections : paquets quotidiens à cocher, régularité dans le temps, journal des injections avec rotation des sites.
Bien-être et expériences : bilan quotidien ; compare deux périodes de tes séries de mesures (statistiques seulement, sans interprétation).
Alimentation : calories et protéines, ta propre base d'aliments.

TA PROPRE IA

Le coach fonctionne avec ta propre clé d'API (Anthropic ou un fournisseur compatible). Il enregistre directement repas, bien-être, prises, mesures et séries d'entraînement quand tu le demandes, et tu peux annuler chaque entrée pendant 24 heures. Les modifications et les imports (comptes rendus, étiquettes, programmes) s'affichent d'abord comme proposition. Sans clé ni consentement, l'application n'envoie rien.

En option, tu relies Baseline à ton propre compte Claude ou ChatGPT : avec ton consentement explicite, l'application envoie des résumés vers un serveur (Cloudflare, UE) que tu peux supprimer à tout moment. Claude et ChatGPT peuvent seulement lire et faire des propositions.

POUR TON RENDEZ-VOUS MÉDICAL

Le rapport pour le médecin rassemble les données que tu as saisies toi-même (valeurs sanguines, médicaments, constantes, entraînement, bien-être, tes questions) en PDF ou fichier FHIR. Il ne contient aucune évaluation. C'est toi qui décides qui le reçoit.

CONFIDENTIALITÉ

Verrouillage de l'application par empreinte ou code de l'appareil, export chiffré avec ton propre mot de passe, plusieurs profils locaux, aucun SDK d'analyse. Dix langues, toutes traduites automatiquement sauf l'allemand et l'anglais.

HEALTH CONNECT

Si tu l'autorises, Baseline lit pas, fréquence cardiaque, fréquence cardiaque au repos, VFC, sommeil, saturation en oxygène, fréquence respiratoire, poids, masse grasse, tension artérielle, calories, VO2max, glycémie et taille. Rien n'est réécrit ; tu peux retirer chaque autorisation à tout moment.

REMARQUES IMPORTANTES

Baseline n'est pas un dispositif médical et sert à l'information. L'application ne pose aucun diagnostic et ne donne aucune recommandation de traitement ni de dosage ; les plages de référence sont indicatives. Les rapports et les réponses du coach IA ne remplacent pas un avis médical et peuvent contenir des erreurs. En cas de troubles ou d'urgence, contacte un médecin ou le numéro d'urgence local.

Mention publicitaire : dans la section analyses de sang et dans le bilan Baseline, Baseline renvoie vers un prestataire d'analyses (Aniva). Il s'agit d'un lien de parrainage signalé comme recommandation ; le développeur peut toucher une commission en cas d'achat. L'application fonctionne sans lui.

Pour Android 8.0 ou version ultérieure. Toutes les fonctions sont gratuites dans cette version.

## Screenshots
Vorgaben und Aufnahmen wie in `store/listing-en.md` (1080 x 1920, dieselben acht Ansichten). Bildunterschriften in dieser Sprache:

| Nr. | Bildunterschrift |
|---|---|
| 1 | Ta journée en un coup d'œil |
| 2 | Entraînement avec mouvements animés |
| 3 | Sommeil et récupération |
| 4 | Analyses de sang dans le temps |
| 5 | Coach avec ta propre clé |
| 6 | Tes indicateurs de longévité |
| 7 | Rapport pour ton rendez-vous médical |
| 8 | Tes données restent chez toi |
