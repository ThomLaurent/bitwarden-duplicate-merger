<div align="center">

# Bitwarden Duplicate Merger

**Trouve et fusionne les identifiants en double de ton coffre Bitwarden, avec un écran de revue avant toute modification.**

### [▶ Essayer la démo en ligne](https://thomlaurent.github.io/bitwarden-duplicate-merger/) · [Télécharger](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest)

<sub>Coffre fictif, dans ton navigateur, rien à installer.</sub>

[![tests](https://github.com/ThomLaurent/bitwarden-duplicate-merger/actions/workflows/tests.yml/badge.svg)](https://github.com/ThomLaurent/bitwarden-duplicate-merger/actions/workflows/tests.yml)
[![release](https://img.shields.io/github/v/release/ThomLaurent/bitwarden-duplicate-merger?label=download)](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest)
[![demo](https://img.shields.io/badge/demo-try%20in%20your%20browser-orange)](https://thomlaurent.github.io/bitwarden-duplicate-merger/)
![python](https://img.shields.io/badge/python-3.10%2B-blue)
![dependencies](https://img.shields.io/badge/dependencies-none-brightgreen)
[![license](https://img.shields.io/badge/license-Unlicense-blue)](../../LICENSE)

[English](../../README.md) · Français · [Español](README.es.md) · [Deutsch](README.de.md) · [简体中文](README.zh-CN.md)

<a href="https://thomlaurent.github.io/bitwarden-duplicate-merger/"><img src="../screenshots/review-conflict.png" alt="Écran de revue : trois identifiants Steam avec deux mots de passe différents" width="900"></a>

</div>

Après un import depuis un navigateur ou un autre gestionnaire, un coffre contient souvent plusieurs fois le même compte : `www.amazon.fr`, `login.amazon.fr` et `amazon.fr/ap/signin`, avec le même identifiant et le même mot de passe. Bitwarden ne sait pas les fusionner, et le faire à la main pour des centaines d'identifiants prend des heures.

Cet outil regroupe ces doublons, propose une fusion pour chaque groupe, te laisse vérifier et modifier chaque décision dans une page web locale, puis applique uniquement ce que tu as validé, via la CLI officielle de Bitwarden.

## Fonctionnement

1. **Lance l'outil.** Il s'ouvre dans sa propre fenêtre, ou dans ton navigateur : essaie sur des données de démo, ou connecte-toi à ton coffre.
2. **Relis les suggestions.** Les identifiants de même domaine et même nom d'utilisateur sont regroupés. Les groupes que la règle ne sait pas trancher (mots de passe différents, passkeys...) te sont signalés.
3. **Modifie ce que tu veux** : quels identifiants fusionner (glisse-en un sur un autre, plusieurs fusions par site si besoin), nom, mot de passe, TOTP, dossier, notes, champs personnalisés, pièces jointes, URIs, identifiants à mettre à la corbeille. Regroupe des identifiants à la main si besoin (`ebay.fr` et `ebay.com`).
4. **Arrête et reprends quand tu veux.** Les décisions sont enregistrées dans un fichier, même après un redémarrage.
5. **Applique** tous les groupes validés, ou quelques-uns. Un rapport liste ce qui a été fait, en commençant par ce que tu as décidé autrement que la règle.

## Garanties

- **Ton mot de passe maître reste en mémoire.** Tape-le dans la page, qui le passe à la CLI Bitwarden officielle par son environnement, jamais sur le disque ni sur une ligne de commande. Ou garde-le complètement hors de l'outil : tape-le dans une fenêtre de terminal où seule la CLI le lit, aussi sûr que d'utiliser `bw` toi-même. Dans les deux cas, l'outil garde la clé de session renvoyée par `bw` en mémoire seulement.
- **Aucun secret n'est écrit sur disque ni journalisé.** Mots de passe, clés TOTP, champs et notes sont comparés en mémoire. La page n'en affiche un que si tu cliques sur « show ».
- **Rien ne change sans ta validation**, et seuls les groupes validés sont appliqués.
- **Pas de plan périmé.** Juste avant chaque groupe, l'outil vérifie auprès de Bitwarden qu'aucun élément n'a changé depuis ta revue. Sinon le groupe est sauté et signalé.
- **Réversible.** Les doublons vont dans la corbeille Bitwarden (30 jours), les éléments conservés gardent leur ID, pièces jointes et passkeys, et une sauvegarde chiffrée est faite avant d'appliquer.
- **Local uniquement.** Dans sa fenêtre, la page parle directement à l'outil, sans port ouvert. Dans le navigateur, elle est servie sur `127.0.0.1` avec un jeton aléatoire. Aucun accès réseau hormis `bw` vers ton serveur Bitwarden, le téléchargement de `bw` ci-dessous, et une vérification au lancement d'une version plus récente de cet outil (elle affiche seulement un lien ; rien n'est téléchargé).
- **CLI Bitwarden officielle.** Si `bw` n'est pas installé, l'outil propose de le télécharger depuis les releases de Bitwarden sur GitHub et vérifie son SHA-256. Il tient cette copie à jour en vérifiant une fois par mois.
- **Petit et lisible.** Environ 3 500 lignes de Python et JavaScript, bibliothèque standard uniquement. Les exécutables Windows et macOS ajoutent une bibliothèque à version figée, pywebview, pour leur fenêtre.

## Démarrage rapide

**Essaie d'abord** sur un coffre fictif, sans CLI Bitwarden ni compte : [démo en ligne](https://thomlaurent.github.io/bitwarden-duplicate-merger/), rien à installer, elle tourne dans ton navigateur. Ou choisis **Try it on demo data** sur la première page, ou lance l'outil avec `--demo` (par exemple `python bw_dedupe.py --demo`). Rien n'est enregistré dans aucun coffre.

<details open>
<summary><b>Windows</b></summary>

1. Télécharge **`bw-dedupe-windows-x64.exe`** dans la [dernière release](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest).
2. Range-le dans un dossier à lui, par exemple un nouveau dossier `bw-dedupe` dans Documents. Tes décisions et rapports sont enregistrés à côté.
3. Double-clique dessus. Si Windows affiche « Windows a protégé votre ordinateur », clique sur **Informations complémentaires**, puis **Exécuter quand même** : le fichier n'est pas signé.
4. L'outil s'ouvre dans sa propre fenêtre. Choisis **Try it on demo data** pour faire un tour sur un coffre fictif, ou **Use my Bitwarden vault**.
5. La première fois, la page propose de télécharger l'outil en ligne de commande officiel de Bitwarden. Choisis ensuite ton serveur (bitwarden.com, bitwarden.eu ou le tien) et connecte-toi avec ton e-mail, ton mot de passe maître et ton code de connexion en deux étapes, dans la page ou, si tu préfères, dans une fenêtre de terminal.

Pour quitter, ferme la fenêtre ou utilise le bouton marche/arrêt en haut à droite. Sans le runtime Microsoft Edge WebView2 (présent dans Windows 10 et 11 sauf s'il a été retiré), l'outil s'ouvre dans ton navigateur et s'arrête tout seul quelques minutes après la fermeture de la page.

</details>

<details>
<summary><b>macOS</b></summary>

1. Télécharge **`bw-dedupe-macos-arm64.zip`** dans la [dernière release](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest). Il fonctionne sur les Mac à puce Apple (M1 ou plus récent) ; sur un Mac Intel, lance-le depuis les sources.
2. Ouvre le zip si Safari ne l'a pas déjà fait, puis range **Bitwarden duplicate merger** dans un dossier à lui, par exemple un nouveau dossier `bw-dedupe` dans Documents. Tes décisions et rapports sont enregistrés à côté.
3. Double-clique dessus. La première fois, macOS refuse car le fichier n'est pas signé : clique sur **OK**, ouvre **Réglages Système**, puis **Confidentialité et sécurité**, descends et clique sur **Ouvrir quand même**, puis confirme.
4. L'outil s'ouvre dans sa propre fenêtre : démo ou ton coffre, téléchargement de l'outil en ligne de commande Bitwarden la première fois, puis connexion.

</details>

<details>
<summary><b>Linux</b></summary>

Télécharge **`bw-dedupe-linux-x64`** dans la [dernière release](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest), puis dans un terminal :

```bash
chmod +x bw-dedupe-linux-x64
```
```bash
./bw-dedupe-linux-x64
```

Suis ensuite la page qui s'ouvre dans ton navigateur.

</details>

<details>
<summary><b>Depuis les sources</b> (tout système avec Python 3.10+)</summary>

Rien à installer :

```bash
git clone https://github.com/ThomLaurent/bitwarden-duplicate-merger
```
```bash
cd bitwarden-duplicate-merger
```
```bash
python bw_dedupe.py
```

</details>

Les exécutables embarquent leur propre Python : ils continuent de fonctionner quel que soit ton Python, tant que `bw` garde ses commandes. Chacun est construit par GitHub Actions depuis ce dépôt et se vérifie avec :

```bash
gh attestation verify bw-dedupe-windows-x64.exe --repo ThomLaurent/bitwarden-duplicate-merger
```

Détails (en anglais) : [guide d'utilisation](../USAGE.md).

## État du projet

Cet outil est partagé **tel quel** et ne sera probablement pas amélioré. Je l'ai fait pour nettoyer mon propre coffre, et j'ai préféré le partager ouvertement plutôt que le garder pour moi. J'espère qu'il t'évitera le temps et les tokens nécessaires pour construire la même chose, et surtout les heures à fusionner des centaines d'identifiants à la main.

Testé à la main sous Windows uniquement. Les exécutables macOS et Linux sont construits et passent les tests automatiques, mais n'ont pas été essayés à la main.

Les issues ouvertes sont ma propre liste de choses à faire plus tard. Les issues et pull requests des autres risquent de rester sans réponse. Les forks sont les bienvenus : le code est dans le domaine public ([Unlicense](../../LICENSE)), et [AGENTS.md](../../AGENTS.md) l'explique à toi comme aux assistants de code IA.

Projet sans lien avec Bitwarden, Inc. « Bitwarden » est une marque de Bitwarden, Inc.
