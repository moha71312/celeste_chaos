# Guide du launcher

## 1. Préparer ton PC

1. Installe [Node.js 22 LTS](https://nodejs.org/).
2. Ouvre un terminal dans le dossier du projet.
3. Installe les dépendances avec `npm install`.
4. Lance l’interface avec `npm start`.

## 2. Créer l’installateur `.exe`

1. Lance `npm run dist`.
2. Attends la fin de la compilation.
3. Ouvre le dossier `release/`. L’installateur Windows s’y trouve.
4. Teste l’installateur sur un PC Windows 10 ou 11 64 bits.

Comme l’installateur n’est pas signé avec un certificat, Windows SmartScreen peut afficher un avertissement. Pour une distribution publique, utilise un certificat de signature de code.

## 3. Publier le projet sur GitHub

1. Crée un dépôt GitHub vide.
2. Dans un terminal, lance :

```bash
git init
git add .
git commit -m "Version 1.0.0"
git branch -M main
git remote add origin https://github.com/TON_PSEUDO/TON_DEPOT.git
git push -u origin main
```

3. Remplace `TON_PSEUDO` et `TON_DEPOT` par les valeurs de ton dépôt.

## 4. Publier une mise à jour

1. Incrémente `version` dans `package.json`, par exemple `1.0.1`.
2. Mets aussi `launcherVersion` à `1.0.1` dans `manifest.json`.
3. Lance `npm run dist`.
4. Sur GitHub, crée une release avec le tag `v1.0.1`.
5. Ajoute l’installateur `.exe` et le fichier `manifest.json` aux fichiers de la release.
6. Publie la release.

## 5. Modifier le manifest

Le fichier complet est `manifest.json` à la racine du projet.

Pour chaque mod, vérifie ces champs :

- `id` : identifiant unique, sans espace.
- `name` : nom affiché.
- `version` : version du mod.
- `fileName` : nom du fichier `.jar`.
- `url` : lien HTTPS direct vers le `.jar`.
- `size` : taille en octets.
- `sha256` : empreinte SHA-256 en minuscules.

Sous Windows PowerShell :

```powershell
Get-FileHash -Algorithm SHA256 .\mon-mod.jar
(Get-Item .\mon-mod.jar).Length
```

Pour tes mods personnels :

1. Envoie chaque `.jar` dans les fichiers d’une GitHub Release.
2. Copie le lien direct de téléchargement, qui ressemble à `https://github.com/TON_PSEUDO/TON_DEPOT/releases/download/v1.0.0/NOM_DU_FICHIER.jar`.
3. Ajoute un bloc de mod complet dans `manifest.json` en reprenant la structure des mods publics.
4. Calcule la taille et le SHA-256 de chaque `.jar`.

Publie ensuite le `manifest.json` à une adresse HTTPS accessible, par exemple dans la branche `main` du dépôt. Copie cette adresse dans les réglages du launcher, champ « Adresse du manifest en ligne ».

## 6. Tester

Teste dans cet ordre :

1. Première installation avec un dossier `%APPDATA%\CelesteEtChaos` vide.
2. Mise à jour avec une nouvelle version d’un mod.
3. Coupure Internet pendant un téléchargement : l’ancienne version doit rester.
4. Bouton « Réparer » après avoir supprimé un mod géré.
5. Vérification que tes saves, `options.txt` et tes mods personnels ne sont pas supprimés.

Les tests automatiques ne remplacent pas ces tests sur Windows avec le launcher officiel et tes vraies releases.
