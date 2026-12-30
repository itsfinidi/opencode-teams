<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
    <img alt="OpenCode Teams" width="502" src=".github/assets/logo-light.svg">
  </picture>
</h1>

<p align="center"><strong>Beginne ein Gespräch auf einem Computer. Führe es auf dem anderen weiter.</strong></p>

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
> **Teams ist eine Idee, die gerade geprüft wird: Es gibt noch nichts zu installieren.** Diese Seite beschreibt, was es tun soll, nicht was es tut.

Ein inoffizielles Plugin für OpenCode, das erst noch gebaut werden muss: Du würdest ein Gespräch markieren, OpenCode schließen und es auf dem neuesten Stand vorfinden, wenn du OpenCode auf deinem anderen Computer öffnest. Was du nicht markierst, würde den Computer, auf dem es liegt, nie verlassen.

## Das Problem

OpenCode bewahrt jedes Gespräch auf dem Computer auf, auf dem du es geführt hast. Um zu Hause weiterzumachen, was du im Büro begonnen hast, exportierst und importierst du es heute von Hand oder erklärst dem Agenten alles noch einmal. Der Rückweg ist noch schwieriger: OpenCode aktualisiert kein Gespräch, das schon da ist.

## Wie es funktionieren soll

<table>
<tr>
<td width="50%">

**1 · Markieren**<br>
Wähle das Gespräch, das du auf beiden Computern haben willst. Ein neues ist zunächst nicht markiert.

</td>
<td width="50%">

**2 · Gehen**<br>
Schließe OpenCode. Sobald das Gespräch gespeichert ist, kann dieser Computer ausgeschaltet bleiben.

</td>
</tr>
<tr>
<td width="50%">

**3 · Weitermachen**<br>
Öffne OpenCode auf dem anderen Computer. Das Gespräch ist da, und der Agent weiß, was gesagt wurde.

</td>
<td width="50%">

**4 · Zurückkommen**<br>
Öffne OpenCode wieder auf dem ersten. Was du unterwegs gemacht hast, ist schon da.

</td>
</tr>
</table>

- **Du öffnest nur OpenCode.** Keine Dateien zu verschieben, kein Knopf zu drücken.
- **Es bleibt der gewohnte Chat von OpenCode.** Das aktuelle Gespräch nimmt seinen Platz in deiner Liste ein. Das frühere wird archiviert, nie gelöscht.
- **Wenn du auf beiden Computern geschrieben hast,** bleiben beide Fassungen erhalten, und Teams sagt es dir.
- **Später, mit anderen.** Ein Gespräch an jemanden aus dem Team zu übergeben, der mit seiner eigenen Kopie des Projekts weitermacht, kommt danach.

<details>
<summary><strong>Warum das frühere Gespräch archiviert würde</strong></summary>

OpenCode kann ein Gespräch [exportieren und importieren](https://opencode.ai/docs/build/api/), noch als experimentelle Funktion, aber es [weigert sich, eines zu importieren, das schon da ist](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/session/transfer.ts). Eine Anfrage, es an Ort und Stelle zu aktualisieren, wurde [als nicht geplant geschlossen](https://github.com/anomalyco/opencode/issues/54004). Die Antwort nennt zwei Wege: sich mit einem gemeinsamen OpenCode-Server verbinden oder es als neues Gespräch importieren.

Bei einem gemeinsamen Server arbeitet der Agent mit den Dateien dieses Servers, nicht mit denen des Computers vor dir. Deshalb würde Teams den anderen Weg gehen: das Neue als weiteres Gespräch importieren, prüfen, ob es vollständig ist, und erst dann das frühere archivieren.

Das hat seinen Preis: Links zum früheren Gespräch führen nicht zum neuen, und die archivierten sammeln sich an.

</details>

## Was auf deinem Computer bliebe

- **Jedes Gespräch, das du nicht markiert hast.** Eines zu markieren gibt die übrigen nicht preis.
- **Dein Projekt und sein Git.** Jeder Computer hat seine eigene Kopie, die du wie bisher aktuell hältst.
- **Deine Berechtigungen und deine Schlüssel.** Was du auf einem Computer erlaubt hast, wird auf dem anderen erneut gefragt.
- **Laufende Arbeit.** Ein laufender Befehl oder eine halb geschriebene Antwort bleibt dort, wo sie begonnen hat.

Ein Gespräch zu empfangen würde nichts ausführen: keine Befehle, keine Werkzeuge und keine Anfragen an ein Modell.

> [!WARNING]
> Ein markiertes Gespräch reist mit allem, was darin gesagt wurde. Dazu können Codeteile, Pfade oder ein eingefügter Schlüssel gehören.

## Wo die Gespräche liegen würden

Zuerst in einem GitHub-Repository von dir: Du musst keinen Server einrichten, und es ist erreichbar, wenn dein anderer Computer aus ist. Später dort, wo du willst, etwa auf einem NAS, in einem Netzwerkordner oder auf einem VPS.

<details>
<summary><strong>Was die Ablage in einem Repository bedeutet</strong></summary>

- Wer das Repository öffnen kann, kann alle Gespräche darin lesen. Um nur einige zu teilen, bräuchte es ein weiteres Repository oder Verschlüsselung.
- Git behält, was du löschst: Ein Schlüssel, der in ein Gespräch geraten ist, stünde weiterhin im Verlauf.

Wie mit beidem umzugehen ist, muss noch entschieden werden, und zwar bevor Teams mit echten Gesprächen verwendet wird.

</details>

<a id="status"></a>

## Wie weit es ist

Die Idee wird geprüft. Was bekannt ist, stammt aus der öffentlichen Dokumentation und dem Code von OpenCode 2.7.0: Ausprobiert wurde noch nichts.

Als Erstes ist mit erfundenen Gesprächen zu prüfen, ob eines auf dem Hin- und Rückweg seinen ganzen Kontext behält und ob ein Plugin es beim Öffnen von OpenCode von selbst aktualisieren kann. Wenn nicht, ändert sich die Idee, und diese Seite wird es sagen.

<details>
<summary><strong>Was noch nicht bekannt ist</strong></summary>

- Ob der Agent auf dem anderen Computer dasselbe erhält, wenn OpenCode ein langes Gespräch komprimiert hat, wenn es Anhänge gibt oder ein anderes Modell verwendet wird.
- Wie ein Plugin exportieren und importieren würde: Die [Dokumentation der Server-Plugins](https://opencode.ai/docs/build/plugins/server/) führt es nicht unter dem auf, was sie mit einer Sitzung tun können.
- Was weggelassen wird, solange du nichts anderes sagst, etwa Anhänge und die Ausgabe von Werkzeugen.
- Wie du ein Gespräch markieren und sehen würdest, dass es aktuell ist, in OpenCode Desktop und im Terminal, unter Linux, macOS und Windows.

</details>

Arbeitest du an mehr als einem Computer? [Erzähl, wie du es heute machst](https://github.com/itsfinidi/opencode-teams/discussions): Das hilft zu entscheiden, worauf es ankommt.

Die Anleitungen in anderen Sprachen wurden ohne Prüfung durch Muttersprachler übersetzt; Korrekturen sind willkommen.

## Projekt

[Änderungen](CHANGELOG.md) · [Issues](https://github.com/itsfinidi/opencode-teams/issues/new/choose) · [Diskussionen](https://github.com/itsfinidi/opencode-teams/discussions) · [Mitwirken](CONTRIBUTING.md) · [Sicherheit](SECURITY.md) · [MIT-Lizenz](LICENSE)

[![Contributors](https://contrib.rocks/image?repo=itsfinidi/opencode-teams)](https://github.com/itsfinidi/opencode-teams/graphs/contributors)

<details>
<summary><strong>Aktivität</strong></summary>

[Commits](https://github.com/itsfinidi/opencode-teams/commits/main/) · [Pulse](https://github.com/itsfinidi/opencode-teams/pulse) · [★](https://github.com/itsfinidi/opencode-teams/stargazers)

[![Star History](https://api.star-history.com/svg?repos=itsfinidi/opencode-teams&type=Date)](https://star-history.com/#itsfinidi/opencode-teams&Date)

</details>
