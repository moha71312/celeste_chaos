# Céleste et Chaos — launcher Windows

![Aperçu de l’écran d’accueil](docs/apercu-accueil.png)

Launcher Electron + TypeScript pour Minecraft Java 1.21.1, Fabric Loader 0.20.1 et Java 21.

## Démarrage rapide

Prérequis : Node.js 22 LTS et npm.

```bash
npm install
npm start
```

Tests :

```bash
npm test
```

Créer l’installateur Windows :

```bash
npm run dist
```

L’installateur `.exe` est créé dans `release/`.

## Emplacements

- Dossier du jeu : `%APPDATA%\CelesteEtChaos`
- Mods gérés : `%APPDATA%\CelesteEtChaos\mods`
- Sauvegardes : `%APPDATA%\CelesteEtChaos\saves`
- Captures : `%APPDATA%\CelesteEtChaos\screenshots`
- Profil officiel : `%APPDATA%\.minecraft\launcher_profiles.json`

Le launcher ne supprime ni les saves, ni `options.txt`, ni les mods ajoutés par le joueur.

## Images

Les images sont dans `src/renderer/assets/`. Remplace `logo.png`, `accueil.svg`, `aurelia.svg`, `arene.svg`, `shogun.svg`, `legendaires.svg` et `petale.svg` par tes propres images en gardant ces noms, ou modifie les chemins dans `src/renderer/index.html` et `manifest.json`.

## Guides

- [Créer l’installateur et publier une mise à jour](guides/GUIDE.md)
- [Modifier le manifest](guides/MANIFEST.md)
- [Préparer la version 2 avec Microsoft](guides/VERSIONE2.md)
