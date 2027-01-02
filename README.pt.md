<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
    <img alt="OpenCode Teams" width="502" src=".github/assets/logo-light.svg">
  </picture>
</h1>

<p align="center"><strong>Comece uma conversa num computador. Continue-a no outro.</strong></p>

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
> **O Teams é uma ideia em estudo: ainda não há nada para instalar.** Esta página conta o que se pretende que faça, não o que faz.

Um plugin não oficial para o OpenCode, ainda por construir: marcaria uma conversa, fecharia o OpenCode e encontrá-la-ia atualizada ao abrir o OpenCode no seu outro computador. O que não marcar nunca sairia do computador onde está.

## O problema

O OpenCode guarda cada conversa no computador onde a teve. Para continuar em casa o que começou no escritório, hoje exporta-a e importa-a à mão, ou explica tudo outra vez ao agente. Voltar é ainda mais difícil: o OpenCode não atualiza uma conversa que já lá está.

## Como se pretende que funcione

<table>
<tr>
<td width="50%">

**1 · Marque-a**<br>
Escolha a conversa que quer nos dois computadores. Uma nova começa sem marca.

</td>
<td width="50%">

**2 · Saia**<br>
Feche o OpenCode. Depois de a conversa estar guardada, esse computador pode ficar desligado.

</td>
</tr>
<tr>
<td width="50%">

**3 · Continue**<br>
Abra o OpenCode no outro computador. A conversa está lá, e o agente sabe o que foi dito.

</td>
<td width="50%">

**4 · Volte**<br>
Abra outra vez o OpenCode no primeiro. O que fez fora já lá está.

</td>
</tr>
</table>

- **Só tem de abrir o OpenCode.** Sem ficheiros para mover nem botões para premir.
- **Continua a ser o chat habitual do OpenCode.** A conversa atualizada ocupa o seu lugar na lista. A anterior é arquivada, nunca eliminada.
- **Se escreveu nos dois computadores,** as duas versões são conservadas e o Teams avisa-o.
- **Mais tarde, com outras pessoas.** Passar uma conversa a um colega, que continua a partir da sua própria cópia do projeto, vem depois.

<details>
<summary><strong>Porque é que a conversa anterior seria arquivada</strong></summary>

O OpenCode consegue [exportar e importar](https://opencode.ai/docs/build/api/) uma conversa, ainda como função experimental, mas [recusa importar uma que já lá está](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/session/transfer.ts). Um pedido para a atualizar no próprio lugar foi [fechado como não previsto](https://github.com/anomalyco/opencode/issues/54004). A resposta sugere dois caminhos: ligar-se a um servidor OpenCode partilhado, ou importá-la como conversa nova.

Com um servidor partilhado, o agente trabalha com os ficheiros desse servidor, não com os do computador que tem à frente. Por isso o Teams seguiria o outro caminho: importar o que é novo como outra conversa, verificar que está completa e só então arquivar a anterior.

Tem um preço: as ligações para a conversa anterior não levam à nova, e as arquivadas acumulam-se.

</details>

## O que ficaria no seu computador

- **Todas as conversas que não marcou.** Marcar uma não revela as restantes.
- **O seu projeto e o respetivo Git.** Cada computador tem a sua própria cópia, que mantém atualizada como agora.
- **As suas permissões e as suas chaves.** O que permitiu num computador volta a ser perguntado no outro.
- **O trabalho em curso.** Um comando em execução ou uma resposta a meio ficam onde começaram.

Receber uma conversa não executaria nada: nem comandos, nem ferramentas, nem pedidos a um modelo.

> [!WARNING]
> Uma conversa marcada viaja com o que nela foi dito. Isso pode incluir pedaços de código, caminhos ou uma chave que colou.

## Onde ficariam guardadas as conversas

Primeiro, em repositórios privados seus no GitHub: não há nenhum servidor para montar, e estão disponíveis quando o seu outro computador está desligado. Mais tarde, onde escolher, como um NAS, uma pasta de rede ou um VPS.

<details>
<summary><strong>O que implica guardá-las em repositórios</strong></summary>

- As suas conversas ficariam num repositório, e cada uma que partilhasse, noutro só para ela. Quem convidasse leria essa conversa e mais nada do que é seu.
- O texto não seria cifrado, pelo menos no início: quem puder abrir um repositório pode ler tudo o que contém.
- O Git conserva o que elimina: uma chave que foi parar a uma conversa continuaria no histórico.

Nenhuma das formas de deixar conteúdo de fora experimentadas até agora impede que saia uma chave escrita numa mensagem e, ao mesmo tempo, permite continuar. Teria de ver o que diz uma conversa antes de a marcar.

</details>

<a id="status"></a>

## Em que ponto está

A ideia está em estudo e as suas primeiras peças estão a ser escritas. O que se segue foi visto [num laboratório](dev/lab/), com um plugin feito só para isso, conversas inventadas e um modelo fictício, no OpenCode 2.7.0 e em Linux. Dois perfis separados na mesma máquina faziam de dois computadores.

- **Ida e volta.** Só por abrir o OpenCode, escrever e fechá-lo, uma conversa passou para o outro perfil e voltou atualizada. O modelo recebeu tudo o que tinha sido decidido, uma só vez e por ordem. As primeiras peças do Teams também o fizeram, através de um repositório Git no mesmo disco.
- **O que não foi marcado ficou.** Não havia nada dessas conversas no sítio que ambos partilhavam.
- **Receber não executou nada.** Nem ferramentas nem pedidos ao modelo, e também não chegaram permissões.
- **Nada se perdeu.** Quando o OpenCode foi terminado a meio, acabou o trabalho na abertura seguinte. Quando se tinha escrito nos dois, ficaram as duas versões, inteiras.

<details>
<summary><strong>Que limites se viram</strong></summary>

- Só recebe ao abrir o OpenCode. Se ficar aberto nos dois computadores e escrever em ambos, acaba com duas versões.
- Se o OpenCode se fechar a meio de uma resposta, continua-a sozinho no arranque seguinte, mesmo que a conversa tenha avançado noutro sítio.
- As sessões filhas não viajam, só o que responderam.
- Se o outro computador não tiver o mesmo modelo, é preciso escolher outro.
- Tudo assenta em exportar e importar, uma função experimental do OpenCode que pode mudar.

</details>

<details>
<summary><strong>O que ainda não se sabe</strong></summary>

- Como funciona com o GitHub, através de uma rede e entre dois computadores reais.
- Como funciona com o OpenCode em macOS e Windows.
- Como funciona, no OpenCode, passar uma conversa a outra pessoa: até agora só se experimentou com um simulado.
- O que deixar de fora se não disser o contrário, como os anexos e a saída das ferramentas.
- Como marcaria uma conversa e veria que está atualizada, no OpenCode Desktop e no terminal.

</details>

Trabalha em mais do que um computador? [Conte como o faz hoje](https://github.com/itsfinidi/opencode-teams/discussions): ajuda a decidir o que importa.

Os guias noutros idiomas foram traduzidos sem a revisão de um falante nativo; as correções são bem-vindas.

## Projeto

[Alterações](CHANGELOG.md) · [Issues](https://github.com/itsfinidi/opencode-teams/issues/new/choose) · [Discussões](https://github.com/itsfinidi/opencode-teams/discussions) · [Contribuir](CONTRIBUTING.md) · [Segurança](SECURITY.md) · [Licença MIT](LICENSE)

[![Contributors](https://contrib.rocks/image?repo=itsfinidi/opencode-teams)](https://github.com/itsfinidi/opencode-teams/graphs/contributors)

<details>
<summary><strong>Atividade</strong></summary>

[Commits](https://github.com/itsfinidi/opencode-teams/commits/main/) · [Pulse](https://github.com/itsfinidi/opencode-teams/pulse) · [★](https://github.com/itsfinidi/opencode-teams/stargazers)

[![Star History](https://api.star-history.com/svg?repos=itsfinidi/opencode-teams&type=Date)](https://star-history.com/#itsfinidi/opencode-teams&Date)

</details>
