# Préparer la version 2 avec Microsoft

La version 1 n’utilise aucun mot de passe. Elle crée un profil dans le launcher officiel puis ouvre ce launcher.

La version 2 pourra lancer Minecraft directement avec une connexion Microsoft officielle. Elle demandera une préparation côté Microsoft :

1. Ouvre le [centre d’administration Microsoft Entra](https://entra.microsoft.com/).
2. Crée une inscription d’application de type client public pour bureau.
3. Autorise les comptes professionnels et les comptes Microsoft personnels.
4. Ajoute l’URI de redirection publique `http://localhost`.
5. Autorise les flux clients publics dans la section Authentication.
6. Copie l’identifiant de l’application. N’ajoute pas de secret client dans le launcher.

Le launcher devra ensuite demander les jetons Xbox Live et Minecraft via les services officiels, sans jamais enregistrer ton mot de passe. Mojang ne demande pas d’inscription de développeur pour cette connexion : la configuration se fait côté Microsoft Entra ID, avec un compte Minecraft valide.

Cette partie n’est pas implémentée dans la version 1.
