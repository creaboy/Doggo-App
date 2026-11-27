# 🐾 Doggo App

Application mobile et web pour découvrir, tracer et partager des balades adaptées aux chiens (liberté sans laisse, points d'eau, alertes et dangers, tracés GPS, etc.).

L'application est construite avec :
- **Backend :** Python FastAPI + Motor (MongoDB asynchrone) + OSRM (routage piéton OpenStreetMap)
- **Frontend :** React Native / Expo + Leaflet / OpenFreeMap (Web, iOS et Android via Expo Go)
- **Base de données :** MongoDB

---

## ⚡ Démarrage en 1 seule commande (Recommandé)

### Sur Windows (PowerShell) :
Exécutez simplement :
```powershell
.\start-dev.ps1
```
*(ou double-cliquez sur `start-dev.bat`)*

### Sur macOS / Linux / Git Bash :
```bash
./start-dev.sh
```

**Ce script s'occupe de tout automatiquement :**
1. Démarre MongoDB (via Docker ou détecte votre instance locale).
2. Détecte automatiquement l'adresse IP locale de votre machine sur le réseau Wi-Fi.
3. Configure `frontend/.env` avec la bonne URL de l'API pour que votre téléphone puisse s'y connecter avec Expo Go.
4. Lance le backend FastAPI en arrière-plan.
5. Lance le serveur Expo au premier plan (vous pouvez scanner le QR code directement sur votre téléphone ou taper `w` pour tester sur votre navigateur web).
6. Arrête tous les services proprement lorsque vous faites `Ctrl+C`.

Le projet utilise **Expo SDK 58** et doit être ouvert avec Expo Go pour SDK 58. Le lanceur vérifie Node.js et réinstalle les dépendances avec `npm ci` lorsque `package.json` ou `package-lock.json` change, même si `node_modules` existe déjà. Il affiche le SDK installé et lance explicitement Expo Go.

Après une mise à jour, fermez l'ancien terminal puis lancez `start-dev.bat -ClearCache` (ou `./start-dev.ps1 -ClearCache` dans PowerShell). Le cache est aussi vidé automatiquement lorsque la version Expo installée change. Mettre à jour uniquement l'application Expo Go sur le téléphone ne met pas à jour le SDK du projet.

---

## 🚀 Démarrage manuel (étape par étape)

### Prérequis
- **Node.js** (22.13+, 24.3+ ou 26+) et **npm**
- **Python** (v3.10+) et **pip**
- **MongoDB** (installé localement ou via Docker)
- Application **Expo Go** installée sur votre smartphone (disponible sur l'App Store / Google Play) si vous souhaitez tester sur mobile.

---

### 1. Démarrer la base de données (MongoDB)

Si vous avez Docker installé, lancez simplement :
```bash
docker compose up -d
```
Cela démarrera une instance MongoDB accessible sur `mongodb://localhost:27017`.

*(Si vous avez déjà MongoDB installé en local ou sur MongoDB Atlas, vous pouvez directement utiliser votre URI).*

---

### 2. Démarrer le Backend (FastAPI)

1. Rendez-vous dans le dossier `backend` :
   ```bash
   cd backend
   ```

2. Créez un environnement virtuel Python et activez-le :
   ```bash
   python -m venv venv
   source venv/bin/activate  # Sur Windows : venv\Scripts\activate
   ```

3. Installez les dépendances :
   ```bash
   pip install -r requirements.txt
   ```

4. *(Optionnel)* Créez votre fichier `.env` si besoin (un fichier `.env.example` est fourni) :
   ```bash
   cp .env.example .env
   ```

5. Lancez le serveur FastAPI :
   ```bash
   uvicorn server:app --reload --host 0.0.0.0 --port 8000
   ```
   *L'API est accessible sur `http://localhost:8000`. La documentation interactive Swagger est disponible sur `http://localhost:8000/docs`.*

---

#### Activer la modération des balades

Dans `backend/.env`, ajoutez `DOGGO_ADMIN_USER_IDS=user_…` avec le `user_id` du compte à autoriser (disponible via `GET /api/auth/me` une fois connecté ou dans la collection MongoDB `users`). Séparez les identifiants par des virgules pour ajouter plusieurs comptes. Redémarrez le backend, puis reconnectez-vous. Le compte configuré peut traiter les signalements depuis **Profil → Modération des balades**.

#### Essayer la recherche de chiens

Avec le lanceur de développement et MongoDB en local, ouvrez **Chiens → Ajouter six profils de test ici**. Le bouton utilise la commune choisie ou propose la localisation si aucune zone n’est sélectionnée. L’onglet affiche un compte de test pour essayer d’accepter une invitation depuis **Profil → Amis**. Les profils générés sont propres au compte qui les crée et le bouton peut être utilisé à nouveau pour changer leur zone.

Dans ce même mode, **Parc Montsouris urbain** reçoit six avis fictifs au démarrage et porte le badge **Vérifiée · Démo**. Activez **Balade vérifiée** dans les filtres rapides de l’exploration pour la retrouver.

### 3. Démarrer le Frontend (Expo)

1. Dans un autre terminal, rendez-vous dans le dossier `frontend` :
   ```bash
   cd frontend
   ```

2. Installez les dépendances :
   ```bash
   npm ci
   ```

3. Configurez les variables d'environnement dans un fichier `.env` :
   ```bash
   cp .env.example .env
   ```

   **Important pour tester avec Expo Go sur mobile :**
   - Ouvrez `frontend/.env` et remplacez `localhost` par l'adresse IP locale de votre ordinateur sur votre réseau Wi-Fi (ex: `http://192.168.1.50:8000`).
   - Assurez-vous que votre smartphone et votre ordinateur sont connectés au **même réseau Wi-Fi**.

4. Lancez le serveur Expo :
   ```bash
   npx expo start
   ```

5. **Tester :**
   - **Sur votre téléphone :** Scannez le QR Code affiché dans le terminal avec l'application **Expo Go** (Android) ou l'appareil photo (iOS).
   - **Sur le Web :** Appuyez sur `w` dans le terminal pour ouvrir la version web dans votre navigateur (`http://localhost:8081`).
   - **Sur émulateur :** Appuyez sur `a` (Android Emulator) ou `i` (iOS Simulator).

---

## 🔑 Compte de démonstration

Au premier démarrage du backend, des balades de test et un compte démo sont automatiquement créés :
- **Email :** `demo@doggo.app`
- **Mot de passe :** `demo1234`

Vous pouvez également créer un nouveau compte directement depuis l'écran de connexion ("Create account").

---

## 🗺️ Cartographie et Routage

- **Fond par défaut :** Liberty d'[OpenFreeMap](https://openfreemap.org/quick_start/), sans inscription ni clé API, avec ses libellés et points d'intérêt. Leaflet conserve les interactions et les superpositions de balades ; MapLibre GL affiche le fond vectoriel Liberty. Le même document fonctionne dans une iframe web et une WebView mobile, sans module natif supplémentaire.
- **Comparer les fonds :** si CARTO est configuré, le petit bouton de fonds de carte ouvre le choix Liberty / CARTO Voyager. Changer de fond conserve le cadrage, les tracés, les points et le GPS.
- **CARTO Voyager (optionnel) :** renseignez `EXPO_PUBLIC_CARTO_API_KEY` dans `frontend/.env` puis redémarrez Expo pour activer Voyager. [Obtenez votre propre clé CARTO](https://www.carto.com/basemaps/apikey/). Sans clé, Liberty fonctionne sans afficher de sélecteur ni de message « clé requise ».
- **Attributions :** une seule ligne en bas de la carte cite OpenMapTiles / OpenStreetMap (ou CARTO / OpenStreetMap), avec un lien « Corriger » pour les tracés utilisant le routage FOSSGIS. Les bandeaux Leaflet et les crédits en double ont été retirés.
- **Points d'intérêt :** Liberty conserve son style complet (commerces, services et autres libellés, selon le niveau de zoom et les données OpenStreetMap). Les points d'eau, dangers et autres contributions des balades sont affichés au-dessus des deux fonds.
- **Routage piéton et recalage GPS :** FOSSGIS / OSRM via le backend. `OSRM_ROUTING_BASE_URL` permet de configurer une instance compatible. Le fond de carte et le routage sont deux services distincts.
- **GPS :** enregistrement au premier plan ; conservez Doggo ouvert pendant la balade.

## Créer une balade

1. **Tracer** : choisir d’abord « Dessiner sur la carte » ou « Marcher avec le GPS ». La carte occupe ensuite l’espace disponible ; les détails sont rangés dans « Outils ». En dessin, « Chemins » calcule le parcours piéton et « Libre » permet de couper à travers champs après confirmation. Si aucun chemin ne rejoint les points, le même choix est proposé, y compris lors de la fermeture de la boucle. Les passages libres gardent la couleur du segment et sont en pointillés. Le bouton « Nouveau segment » marque un changement de portion pendant la marche. Un appui long (550 ms) ouvre un repère d’intérêt ou de danger ; déplacer le doigt ou pincer annule cet appui.
2. **Affiner** : toucher une portion pour la découper et renseigner ses caractéristiques, intérêts, dangers et conseils. Toucher un point numéroté pour le supprimer ou le déplacer ; les portions voisines sont recalculées. Le départ reste fixe. Les retouches conservent les repères et les détails des segments.
3. **Finaliser** : titre, description et informations générales, puis publication. A est l’itinéraire principal ; B, C… sont des boucles optionnelles partageant son départ. Elles peuvent être dessinées depuis zéro ou copiées puis retouchées. La fiche de balade permet de choisir une boucle et de consulter ses portions.

Les variantes et leurs repères sont enregistrés dans la même balade. L’API vérifie toutes les boucles avant de créer le document. Les anciennes balades à itinéraire unique restent compatibles ; aucune migration ni dépendance supplémentaire n’est nécessaire. La durée saisie correspond à A.

Les segments confirmés hors chemin sont enregistrés avec `off_path: true` ; ils restent modifiables et publiables sans être à nouveau soumis au routage. Si le recalage GPS échoue au moment de terminer, l’utilisateur peut conserver explicitement sa trace brute. La validation vérifie la continuité et la fermeture géométriques de la boucle, sans imposer une proximité avec un chemin connu.

## Authentification autonome

L'inscription et la connexion par email/mot de passe sont gérées par l'API et MongoDB. Aucun service d'authentification externe n'est appelé. Les sessions existantes sont conservées jusqu'à leur expiration normale. Les comptes créés uniquement via l'ancien fournisseur Google n'ont pas de mot de passe local : leur accès par email nécessite un processus de récupération de compte, qui n'est pas encore implémenté. La connexion Google et l'ancien échange de session ont été retirés.

## Vérification

```bash
cd frontend
npm test
npm run typecheck
npm run lint
```

Pour les tests backend : installez `backend/requirements-dev.txt`, démarrez l'API et MongoDB sur une **base de test**, définissez `EXPO_PUBLIC_BACKEND_URL`, puis lancez `python -m pytest backend/tests`. Ces tests créent des données. Le fichier `test_auth_standalone.py` utilise une base en mémoire et peut être exécuté seul sans MongoDB ni service externe.

---

## 📂 Structure du projet

```
Doggo-App/
├── backend/                  # API Backend (FastAPI + MongoDB)
│   ├── server.py             # Points d'API REST (Auth, Balades, Avis, POIs, Dangers)
│   ├── route_geometry.py     # Algorithmes de géométrie et calculs de distance
│   ├── walking_routing.py    # Routage piéton et accrochage GPS (OSRM)
│   └── requirements.txt      # Dépendances Python
├── frontend/                 # Application mobile & web (React Native / Expo)
│   ├── app/                  # Routes et écrans (Expo Router)
│   │   ├── (tabs)/           # Onglets principaux (Explorer, Créer, Favoris, Profil)
│   │   ├── auth/             # Écran d'authentification (Connexion / Inscription)
│   │   └── walk/[id].tsx     # Fiche détaillée d'une balade
│   ├── src/                  # Composants, Hooks et Contexte
│   │   ├── AuthContext.tsx   # Gestion de la session utilisateur
│   │   ├── DoggoMap.tsx      # Contrôleur carte / GPS
│   │   ├── maps/             # Rendu Leaflet partagé et transports web/mobile
│   │   ├── useRouteRecorder.ts # Enregistrement GPS en direct
│   │   └── api.ts            # Client HTTP API
│   ├── app.json              # Configuration Expo (Nom, Bundle ID, Permissions)
│   └── package.json          # Dépendances NPM
├── docker-compose.yml        # Déploiement MongoDB en local
└── README.md
```
