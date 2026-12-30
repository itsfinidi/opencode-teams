<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
    <img alt="OpenCode Teams" width="502" src=".github/assets/logo-light.svg">
  </picture>
</h1>

<p align="center"><strong>Comece uma conversa em um computador. Continue no outro.</strong></p>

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
> **O Teams é uma ideia em estudo: ainda não há nada para instalar.** Esta página conta o que ele deve fazer, não o que faz.

Um plugin não oficial para o OpenCode, ainda por construir: você marcaria uma conversa, fecharia o OpenCode e a encontraria em dia ao abrir o OpenCode no seu outro computador. O que você não marcar nunca sairia do computador onde está.

## O problema

O OpenCode guarda cada conversa no computador onde ela aconteceu. Para continuar em casa o que você começou no escritório, hoje é preciso exportar e importar à mão, ou explicar tudo de novo ao agente. Voltar é ainda mais difícil: o OpenCode não atualiza uma conversa que já está lá.

## Como deve funcionar

<table>
<tr>
<td width="50%">

**1 · Marque**<br>
Escolha a conversa que você quer nos dois computadores. Uma nova começa sem marca.

</td>
<td width="50%">

**2 · Saia**<br>
Feche o OpenCode. Depois que a conversa é salva, esse computador pode ficar desligado.

</td>
</tr>
<tr>
<td width="50%">

**3 · Continue**<br>
Abra o OpenCode no outro computador. A conversa está lá, e o agente sabe o que foi dito.

</td>
<td width="50%">

**4 · Volte**<br>
Abra o OpenCode de novo no primeiro. O que você fez fora já está lá.

</td>
</tr>
</table>

- **Você só abre o OpenCode.** Sem arquivos para mover nem botões para apertar.
- **Continua sendo o chat de sempre do OpenCode.** A conversa em dia ocupa o lugar dela na sua lista. A anterior é arquivada, nunca excluída.
- **Se você escreveu nos dois computadores,** as duas versões são mantidas e o Teams avisa você.
- **Mais adiante, com outras pessoas.** Passar uma conversa para um colega, que continua a partir da própria cópia do projeto, vem depois.

<details>
<summary><strong>Por que a conversa anterior seria arquivada</strong></summary>

O OpenCode consegue [exportar e importar](https://opencode.ai/docs/build/api/) uma conversa, ainda como recurso experimental, mas [se recusa a importar uma que já está lá](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/session/transfer.ts). Um pedido para atualizá-la no próprio lugar foi [fechado como não planejado](https://github.com/anomalyco/opencode/issues/54004). A resposta sugere dois caminhos: conectar-se a um servidor OpenCode compartilhado, ou importá-la como uma conversa nova.

Com um servidor compartilhado, o agente trabalha com os arquivos desse servidor, não com os do computador à sua frente. Por isso o Teams seguiria o outro caminho: importar o que é novo como outra conversa, verificar se está completa e só então arquivar a anterior.

Isso tem um preço: os links para a conversa anterior não levam à nova, e as arquivadas se acumulam.

</details>

## O que ficaria no seu computador

- **Todas as conversas que você não marcou.** Marcar uma não revela as outras.
- **Seu projeto e o Git dele.** Cada computador tem a própria cópia, que você mantém em dia como faz hoje.
- **Suas permissões e suas chaves.** O que você permitiu em um computador é perguntado de novo no outro.
- **O trabalho em andamento.** Um comando em execução ou uma resposta pela metade ficam onde começaram.

Receber uma conversa não executaria nada: nem comandos, nem ferramentas, nem solicitações a um modelo.

> [!WARNING]
> Uma conversa marcada viaja com o que foi dito nela. Isso pode incluir trechos de código, caminhos ou uma chave que você colou.

## Onde as conversas ficariam guardadas

Primeiro, em um repositório seu no GitHub: não há servidor para montar, e ele está disponível quando o seu outro computador está desligado. Depois, onde você escolher, como um NAS, uma pasta de rede ou um VPS.

<details>
<summary><strong>O que significa guardá-las em um repositório</strong></summary>

- Quem puder abrir o repositório pode ler todas as conversas que há nele. Para compartilhar só algumas seria preciso outro repositório, ou criptografia.
- O Git guarda o que você exclui: uma chave que foi parar em uma conversa continuaria no histórico.

Como resolver as duas coisas ainda está por decidir, e precisa ser decidido antes de usar o Teams com conversas reais.

</details>

<a id="status"></a>

## Em que ponto está

A ideia está em estudo. O que se sabe vem da leitura da documentação e do código públicos do OpenCode 2.7.0: nada foi testado ainda.

A primeira coisa a verificar, com conversas inventadas, é se uma mantém todo o contexto na ida e na volta, e se um plugin consegue colocá-la em dia sozinho quando o OpenCode abre. Se não conseguir, a ideia vai mudar e esta página vai dizer isso.

<details>
<summary><strong>O que ainda não se sabe</strong></summary>

- Se o agente recebe o mesmo no outro computador em conversas longas que o OpenCode compactou, com anexos ou com outro modelo.
- Como um plugin exportaria e importaria: a [documentação dos plugins de servidor](https://opencode.ai/docs/build/plugins/server/) não inclui isso entre o que eles podem fazer com uma sessão.
- O que deixar de fora se você não disser o contrário, como os anexos e a saída das ferramentas.
- Como você marcaria uma conversa e veria que ela está em dia, no OpenCode Desktop e no terminal, no Linux, no macOS e no Windows.

</details>

Você trabalha em mais de um computador? [Conte como faz hoje](https://github.com/itsfinidi/opencode-teams/discussions): ajuda a decidir o que importa.

Os guias em outros idiomas foram traduzidos sem a revisão de um falante nativo; correções são bem-vindas.

## Projeto

[Mudanças](CHANGELOG.md) · [Issues](https://github.com/itsfinidi/opencode-teams/issues/new/choose) · [Discussões](https://github.com/itsfinidi/opencode-teams/discussions) · [Contribuir](CONTRIBUTING.md) · [Segurança](SECURITY.md) · [Licença MIT](LICENSE)

[![Contributors](https://contrib.rocks/image?repo=itsfinidi/opencode-teams)](https://github.com/itsfinidi/opencode-teams/graphs/contributors)

<details>
<summary><strong>Atividade</strong></summary>

[Commits](https://github.com/itsfinidi/opencode-teams/commits/main/) · [Pulse](https://github.com/itsfinidi/opencode-teams/pulse) · [★](https://github.com/itsfinidi/opencode-teams/stargazers)

[![Star History](https://api.star-history.com/svg?repos=itsfinidi/opencode-teams&type=Date)](https://star-history.com/#itsfinidi/opencode-teams&Date)

</details>
