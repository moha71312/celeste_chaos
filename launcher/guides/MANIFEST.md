# Manifest

Le manifest décrit les mods, les versions et les actualités.

## Champs principaux

- `manifestVersion` : version du format du manifest.
- `launcherVersion` : version affichée par le launcher.
- `minecraftVersion` : doit rester `1.21.1` pour cette version.
- `fabricLoaderVersion` : doit rester `0.20.1`.
- `javaVersion` : doit rester `21`.
- `discordUrl` : lien HTTPS du serveur Discord.
- `mods` : liste complète des mods gérés.
- `news` : actualités affichées dans l’écran Nouveautés.

## Mise à jour d’un mod

1. Télécharge le nouveau `.jar` depuis Modrinth ou GitHub Releases.
2. Calcule sa taille et son SHA-256.
3. Remplace les champs `version`, `fileName`, `url`, `size` et `sha256` du mod concerné.
4. Ne change pas son `id`, sauf si c’est réellement un autre mod.
5. Publie le manifest à la même adresse HTTPS.

Au prochain lancement, le launcher télécharge seulement les mods dont l’empreinte a changé. Il vérifie la taille et le SHA-256 avant de remplacer l’ancien fichier.

## Actualités

Chaque élément de `news` contient `id`, `title`, `image` et `text`. L’image peut être une URL HTTPS ou le nom d’un SVG placé dans `src/renderer/assets/`.
