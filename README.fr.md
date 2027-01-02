<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
    <img alt="OpenCode Teams" width="502" src=".github/assets/logo-light.svg">
  </picture>
</h1>

<p align="center"><strong>Commencez une conversation sur un ordinateur. Poursuivez-la sur l’autre.</strong></p>

<p align="center">
  <a href="#status"><img alt="Status: idea" src="https://img.shields.io/badge/status-idea-b8480f?style=flat-square"></a>
  <a href="https://github.com/itsfinidi/opencode-teams/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/itsfinidi/opencode-teams/ci.yml?style=flat-square"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-b8480f?style=flat-square"></a>
  <a href="https://opencode.ai"><img alt="For OpenCode" src="https://img.shields.io/badge/for-OpenCode-46576b?style=flat-square"></a>
  <a href="https://github.com/itsfinidi/opencode-teams/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/itsfinidi/opencode-teams?style=flat-square"></a>
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a> · <a href="README.it.md">Italiano</a> · <a href="README.pt.md">Português (PT)</a> · <a href="README.br.md">Português (BR)</a> · <a href="README.zh.md">简体中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a>
</p>

---

> [!IMPORTANT]
> **Teams est une idée à l’étude : il n’y a encore rien à installer.** Cette page décrit ce qu’il est censé faire, pas ce qu’il fait.

Un plugin non officiel pour OpenCode, encore à construire : vous marqueriez une conversation, fermeriez OpenCode et la retrouveriez à jour en ouvrant OpenCode sur votre autre ordinateur. Ce que vous ne marquez pas ne quitterait jamais l’ordinateur où il se trouve.

## Le problème

OpenCode garde chaque conversation sur l’ordinateur où elle a eu lieu. Pour poursuivre chez vous ce que vous avez commencé au bureau, il faut aujourd’hui l’exporter et l’importer à la main, ou tout réexpliquer à l’agent. Le retour est encore plus difficile : OpenCode ne met pas à jour une conversation déjà présente.

## Comment cela devrait fonctionner

<table>
<tr>
<td width="50%">

**1 · Marquez-la**<br>
Choisissez la conversation que vous voulez sur les deux ordinateurs. Une nouvelle conversation n’est pas marquée.

</td>
<td width="50%">

**2 · Partez**<br>
Fermez OpenCode. Une fois la conversation enregistrée, cet ordinateur peut rester éteint.

</td>
</tr>
<tr>
<td width="50%">

**3 · Poursuivez**<br>
Ouvrez OpenCode sur l’autre ordinateur. La conversation est là, et l’agent sait ce qui a été dit.

</td>
<td width="50%">

**4 · Revenez**<br>
Rouvrez OpenCode sur le premier. Ce que vous avez fait ailleurs y est déjà.

</td>
</tr>
</table>

- **Vous ouvrez OpenCode, c’est tout.** Aucun fichier à déplacer, aucun bouton à presser.
- **C’est toujours le chat habituel d’OpenCode.** La conversation à jour prend sa place dans votre liste. La précédente est archivée, jamais supprimée.
- **Si vous avez écrit sur les deux ordinateurs,** les deux versions sont conservées et Teams vous prévient.
- **Plus tard, à plusieurs.** Confier une conversation à un ou une collègue, qui la poursuit depuis sa propre copie du projet, viendra ensuite.

<details>
<summary><strong>Pourquoi la conversation précédente serait archivée</strong></summary>

OpenCode sait [exporter et importer](https://opencode.ai/docs/build/api/) une conversation, fonction encore expérimentale, mais il [refuse d’en importer une déjà présente](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/session/transfer.ts). Une demande visant à la mettre à jour sur place a été [fermée comme non prévue](https://github.com/anomalyco/opencode/issues/54004). La réponse propose deux voies : se connecter à un serveur OpenCode partagé, ou l’importer comme nouvelle conversation.

Avec un serveur partagé, l’agent travaille sur les fichiers de ce serveur, pas sur ceux de l’ordinateur devant vous. C’est pourquoi Teams prendrait l’autre voie : importer les nouveautés comme une autre conversation, vérifier qu’elle est complète et seulement alors archiver la précédente.

Cela a un prix : les liens vers la conversation précédente ne mènent pas à la nouvelle, et les archives s’accumulent.

</details>

## Ce qui resterait sur votre ordinateur

- **Toutes les conversations que vous n’avez pas marquées.** En marquer une ne dévoile pas les autres.
- **Votre projet et son Git.** Chaque ordinateur a sa propre copie, que vous tenez à jour comme maintenant.
- **Vos autorisations et vos clés.** Ce que vous avez autorisé sur un ordinateur est redemandé sur l’autre.
- **Le travail en cours.** Une commande en cours d’exécution ou une réponse à moitié écrite reste là où elle a commencé.

Recevoir une conversation n’exécuterait rien : ni commande, ni outil, ni requête à un modèle.

> [!WARNING]
> Une conversation marquée voyage avec ce qui s’y est dit. Cela peut inclure des morceaux de code, des chemins ou une clé que vous avez collée.

## Où les conversations seraient gardées

D’abord, dans des dépôts GitHub privés à vous : aucun serveur à installer, et ils sont disponibles quand votre autre ordinateur est éteint. Plus tard, là où vous voudrez : un NAS, un dossier réseau ou un VPS, par exemple.

<details>
<summary><strong>Ce qu’impliquent des dépôts</strong></summary>

- Vos conversations iraient dans un dépôt, et chacune de celles que vous partagez dans un autre, rien que pour elle. Les personnes que vous invitez liraient cette conversation, et rien d’autre de ce qui est à vous.
- Le texte ne serait pas chiffré, du moins au début : toute personne pouvant ouvrir un dépôt peut lire tout ce qu’il contient.
- Git garde ce que vous supprimez : une clé glissée dans une conversation resterait dans l’historique.

Aucune des façons d’exclure du contenu essayées jusqu’ici n’empêche une clé écrite dans un message de partir tout en permettant de continuer. Il vous faudrait regarder ce que dit une conversation avant de la marquer.

</details>

<a id="status"></a>

## Où en est le projet

L’idée est à l’étude, et ses premières pièces sont en cours d’écriture. Ce qui suit a été observé [en laboratoire](dev/lab/), avec un plugin fait uniquement pour cela, des conversations inventées et un modèle factice, sur OpenCode 2.7.0 et Linux. Deux profils séparés sur la même machine tenaient lieu des deux ordinateurs.

- **Aller et retour.** Rien qu’en ouvrant OpenCode, en écrivant et en le fermant, une conversation est passée à l’autre profil et en est revenue à jour. Le modèle a reçu tout ce qui avait été décidé, une seule fois et dans l’ordre. Les premières pièces de Teams l’ont fait aussi, à travers un dépôt Git sur le même disque.
- **Ce qui n’était pas marqué est resté.** Rien de ces conversations ne se trouvait à l’endroit que les deux partageaient.
- **Recevoir n’a rien exécuté.** Ni outils ni requêtes au modèle, et aucune autorisation n’a suivi.
- **Rien n’a été perdu.** Quand OpenCode a été tué en cours de route, il a terminé à l’ouverture suivante. Quand on avait écrit des deux côtés, les deux versions sont restées, entières.

<details>
<summary><strong>Les limites constatées</strong></summary>

- Il ne reçoit qu’à l’ouverture d’OpenCode. S’il reste ouvert sur les deux ordinateurs et que vous écrivez sur les deux, vous vous retrouvez avec deux versions.
- Si OpenCode se ferme au milieu d’une réponse, il la poursuit de lui-même au démarrage suivant, même si la conversation a continué ailleurs.
- Les sessions enfants ne voyagent pas, seulement ce qu’elles ont répondu.
- Si l’autre ordinateur n’a pas le même modèle, il faut en choisir un autre.
- Tout repose sur l’exportation et l’importation, une fonction expérimentale d’OpenCode qui pourrait changer.

</details>

<details>
<summary><strong>Ce que l’on ne sait pas encore</strong></summary>

- Comment cela fonctionne avec GitHub, à travers un réseau et entre deux vrais ordinateurs.
- Comment cela fonctionne avec OpenCode sous macOS et Windows.
- Comment se passe, dans OpenCode, la remise d’une conversation à quelqu’un d’autre : elle n’a été essayée qu’avec un OpenCode simulé.
- Ce qu’il faut exclure sauf avis contraire de votre part, comme les pièces jointes et la sortie des outils.
- Comment vous marqueriez une conversation et verriez qu’elle est à jour, dans OpenCode Desktop et dans le terminal.

</details>

Vous travaillez sur plusieurs ordinateurs ? [Racontez comment vous faites aujourd’hui](https://github.com/itsfinidi/opencode-teams/discussions) : cela aide à décider de ce qui compte.

Les guides dans les autres langues ont été traduits sans relecture par un locuteur natif ; les corrections sont les bienvenues.

## Projet

[Journal des modifications](CHANGELOG.md) · [Tickets](https://github.com/itsfinidi/opencode-teams/issues/new/choose) · [Discussions](https://github.com/itsfinidi/opencode-teams/discussions) · [Contribuer](CONTRIBUTING.md) · [Sécurité](SECURITY.md) · [Licence MIT](LICENSE)

[![Contributors](https://contrib.rocks/image?repo=itsfinidi/opencode-teams)](https://github.com/itsfinidi/opencode-teams/graphs/contributors)

<details>
<summary><strong>Activité</strong></summary>

[Commits](https://github.com/itsfinidi/opencode-teams/commits/main/) · [Pulse](https://github.com/itsfinidi/opencode-teams/pulse) · [★](https://github.com/itsfinidi/opencode-teams/stargazers)

[![Star History](https://api.star-history.com/svg?repos=itsfinidi/opencode-teams&type=Date)](https://star-history.com/#itsfinidi/opencode-teams&Date)

</details>
