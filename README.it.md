<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
    <img alt="OpenCode Teams" width="502" src=".github/assets/logo-light.svg">
  </picture>
</h1>

<p align="center"><strong>Inizia una conversazione su un computer. Continuala sull’altro.</strong></p>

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
> **Teams è un’idea allo studio: non c’è ancora nulla da installare.** Questa pagina descrive che cosa dovrebbe fare, non che cosa fa.

Un plugin non ufficiale per OpenCode, ancora da costruire: segneresti una conversazione, chiuderesti OpenCode e la ritroveresti aggiornata aprendo OpenCode sull’altro tuo computer. Ciò che non segni non lascerebbe mai il computer in cui si trova.

## Il problema

OpenCode conserva ogni conversazione sul computer in cui l’hai avuta. Per continuare a casa ciò che hai iniziato in ufficio, oggi la esporti e la importi a mano, oppure rispieghi tutto all’agente. Tornare è ancora più difficile: OpenCode non aggiorna una conversazione che è già lì.

## Come dovrebbe funzionare

<table>
<tr>
<td width="50%">

**1 · Segnala**<br>
Scegli la conversazione che vuoi su entrambi i computer. Una nuova parte senza segno.

</td>
<td width="50%">

**2 · Vai via**<br>
Chiudi OpenCode. Una volta salvata la conversazione, quel computer può restare spento.

</td>
</tr>
<tr>
<td width="50%">

**3 · Continua**<br>
Apri OpenCode sull’altro computer. La conversazione è lì, e l’agente sa che cosa è stato detto.

</td>
<td width="50%">

**4 · Torna**<br>
Riapri OpenCode sul primo. Quello che hai fatto altrove è già lì.

</td>
</tr>
</table>

- **Devi solo aprire OpenCode.** Nessun file da spostare e nessun pulsante da premere.
- **Resta la solita chat di OpenCode.** La conversazione aggiornata prende il suo posto nell’elenco. Quella precedente viene archiviata, mai eliminata.
- **Se hai scritto su entrambi i computer,** si conservano le due versioni e Teams ti avvisa.
- **Più avanti, con altre persone.** Passare una conversazione a chi lavora con te, che la continua dalla propria copia del progetto, viene dopo.

<details>
<summary><strong>Perché la conversazione precedente verrebbe archiviata</strong></summary>

OpenCode può [esportare e importare](https://opencode.ai/docs/build/api/) una conversazione, funzione ancora sperimentale, ma [rifiuta di importarne una che è già lì](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/session/transfer.ts). Una richiesta di aggiornarla sul posto è stata [chiusa come non prevista](https://github.com/anomalyco/opencode/issues/54004). La risposta propone due strade: collegarsi a un server OpenCode condiviso, oppure importarla come nuova conversazione.

Con un server condiviso l’agente lavora con i file di quel server, non con quelli del computer che hai davanti. Per questo Teams prenderebbe l’altra strada: importare le novità come un’altra conversazione, controllare che sia completa e solo allora archiviare la precedente.

Ha un prezzo: i link alla conversazione precedente non portano a quella nuova, e quelle archiviate si accumulano.

</details>

## Che cosa resterebbe sul tuo computer

- **Tutte le conversazioni che non hai segnato.** Segnarne una non svela le altre.
- **Il tuo progetto e il suo Git.** Ogni computer ha la propria copia, e la tieni aggiornata come fai ora.
- **Le tue autorizzazioni e le tue chiavi.** Ciò che hai autorizzato su un computer viene richiesto di nuovo sull’altro.
- **Il lavoro in corso.** Un comando in esecuzione o una risposta scritta a metà restano dove sono iniziati.

Ricevere una conversazione non eseguirebbe nulla: né comandi, né strumenti, né richieste a un modello.

> [!WARNING]
> Una conversazione segnata viaggia con ciò che vi è stato detto. Può includere pezzi di codice, percorsi o una chiave che hai incollato.

## Dove si conserverebbero le conversazioni

All’inizio, in tuoi repository GitHub privati: non c’è alcun server da configurare e sono disponibili quando l’altro computer è spento. In seguito, dove preferisci, per esempio un NAS, una cartella di rete o un VPS.

<details>
<summary><strong>Che cosa comporta conservarle in repository</strong></summary>

- Le tue conversazioni andrebbero in un repository e ognuna di quelle che condividi in un altro, solo per lei. Chi inviti leggerebbe quella conversazione e nient’altro di tuo.
- Il testo non sarebbe cifrato, almeno all’inizio: chi può aprire un repository può leggere tutto ciò che contiene.
- Git conserva ciò che elimini: una chiave finita in una conversazione resterebbe nella cronologia.

Nessuno dei modi di escludere contenuti provati finora impedisce che esca una chiave scritta in un messaggio e, allo stesso tempo, permette di continuare. Dovresti guardare che cosa dice una conversazione prima di segnarla.

</details>

<a id="status"></a>

## A che punto è

L’idea è allo studio e se ne stanno scrivendo i primi pezzi. Quanto segue si è visto [in laboratorio](dev/lab/), con un plugin fatto solo per questo, conversazioni inventate e un modello fittizio, su OpenCode 2.7.0 e Linux. Due profili separati sulla stessa macchina facevano le veci dei due computer.

- **Andata e ritorno.** Solo aprendo OpenCode, scrivendo e chiudendolo, una conversazione è passata all’altro profilo ed è tornata aggiornata. Il modello ha ricevuto tutto ciò che era stato deciso, una volta sola e in ordine. Ci sono riusciti anche i primi pezzi di Teams, attraverso un repository Git sullo stesso disco.
- **Ciò che non era segnato è rimasto.** Non c’era nulla di quelle conversazioni nel posto condiviso dai due.
- **Ricevere non ha eseguito nulla.** Né strumenti né richieste al modello, e non sono arrivati permessi.
- **Non si è perso nulla.** Quando OpenCode è stato terminato a metà, ha finito all’apertura successiva. Quando si era scritto su entrambi, sono rimaste tutte e due le versioni, intere.

<details>
<summary><strong>Quali limiti si sono visti</strong></summary>

- Riceve solo quando apri OpenCode. Se resta aperto su entrambi i computer e scrivi su tutti e due, ti ritrovi con due versioni.
- Se OpenCode si chiude a metà di una risposta, la continua da solo al successivo avvio, anche se la conversazione è andata avanti altrove.
- Le sessioni figlie non viaggiano, solo ciò che hanno risposto.
- Se l’altro computer non ha lo stesso modello, bisogna sceglierne un altro.
- Tutto si basa su esportazione e importazione, una funzione sperimentale di OpenCode che potrebbe cambiare.

</details>

<details>
<summary><strong>Che cosa non si sa ancora</strong></summary>

- Come funziona con GitHub, attraverso una rete e tra due computer veri.
- Come funziona con OpenCode su macOS e Windows.
- Come funziona in OpenCode passare una conversazione a un’altra persona: finora è stato provato solo con uno simulato.
- Che cosa escludere se non indichi altro, come gli allegati e l’output degli strumenti.
- Come segneresti una conversazione e vedresti che è aggiornata, in OpenCode Desktop e nel terminale.

</details>

Lavori su più di un computer? [Racconta come fai oggi](https://github.com/itsfinidi/opencode-teams/discussions): aiuta a decidere che cosa conta.

Le guide nelle altre lingue sono state tradotte senza la revisione di un madrelingua; le correzioni sono benvenute.

## Progetto

[Modifiche](CHANGELOG.md) · [Segnalazioni](https://github.com/itsfinidi/opencode-teams/issues/new/choose) · [Discussioni](https://github.com/itsfinidi/opencode-teams/discussions) · [Contribuire](CONTRIBUTING.md) · [Sicurezza](SECURITY.md) · [Licenza MIT](LICENSE)

[![Contributors](https://contrib.rocks/image?repo=itsfinidi/opencode-teams)](https://github.com/itsfinidi/opencode-teams/graphs/contributors)

<details>
<summary><strong>Attività</strong></summary>

[Commit](https://github.com/itsfinidi/opencode-teams/commits/main/) · [Pulse](https://github.com/itsfinidi/opencode-teams/pulse) · [★](https://github.com/itsfinidi/opencode-teams/stargazers)

[![Star History](https://api.star-history.com/svg?repos=itsfinidi/opencode-teams&type=Date)](https://star-history.com/#itsfinidi/opencode-teams&Date)

</details>
