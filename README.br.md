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

Primeiro, em repositórios privados seus no GitHub: não há servidor para montar, e eles estão disponíveis quando o seu outro computador está desligado. Depois, onde você escolher, como um NAS, uma pasta de rede ou um VPS.

<details>
<summary><strong>O que significa guardá-las em repositórios</strong></summary>

- As suas conversas iriam para um repositório, e cada uma que você compartilhasse, para outro só dela. Quem você convidasse leria essa conversa e mais nada do que é seu.
- O texto não seria criptografado, pelo menos no começo: quem puder abrir um repositório pode ler tudo o que há nele.
- O Git guarda o que você exclui: uma chave que foi parar em uma conversa continuaria no histórico.

Nenhuma das formas de deixar conteúdo de fora testadas até agora impede que saia uma chave escrita em uma mensagem e, ao mesmo tempo, permite continuar. Você teria que olhar o que uma conversa diz antes de marcá-la.

</details>

<a id="status"></a>

## Em que ponto está

A ideia está em estudo e as suas primeiras peças estão sendo escritas. O que segue foi visto [em um laboratório](dev/lab/), com um plugin feito só para isso, conversas inventadas e um modelo fictício, no OpenCode 2.7.0 e no Linux. Dois perfis separados na mesma máquina faziam o papel dos dois computadores.

- **Ida e volta.** Só de abrir o OpenCode, escrever e fechá-lo, uma conversa passou para o outro perfil e voltou em dia. O modelo recebeu tudo o que tinha sido decidido, uma única vez e em ordem. As primeiras peças do Teams também fizeram isso, por meio de um repositório Git no mesmo disco.
- **O que não foi marcado ficou.** Não havia nada dessas conversas no lugar que os dois compartilhavam.
- **Receber não executou nada.** Nem ferramentas nem pedidos ao modelo, e nenhuma permissão veio junto.
- **Nada se perdeu.** Quando o OpenCode foi encerrado no meio do caminho, terminou na abertura seguinte. Quando se tinha escrito nos dois, ficaram as duas versões, inteiras.

<details>
<summary><strong>Que limites apareceram</strong></summary>

- Ele só recebe quando você abre o OpenCode. Se ficar aberto nos dois computadores e você escrever em ambos, acaba com duas versões.
- Se o OpenCode fechar no meio de uma resposta, ele a continua sozinho na próxima vez que iniciar, mesmo que a conversa tenha avançado em outro lugar.
- As sessões filhas não viajam, só o que elas responderam.
- Se o outro computador não tiver o mesmo modelo, é preciso escolher outro.
- Tudo depende de exportar e importar, um recurso experimental do OpenCode que pode mudar.

</details>

<details>
<summary><strong>O que ainda não se sabe</strong></summary>

- Como funciona com o GitHub, por uma rede e entre dois computadores de verdade.
- Como funciona com o OpenCode no macOS e no Windows.
- Como funciona, no OpenCode, passar uma conversa para outra pessoa: até agora isso só foi testado com um simulado.
- O que deixar de fora se você não disser o contrário, como os anexos e a saída das ferramentas.
- Como você marcaria uma conversa e veria que ela está em dia, no OpenCode Desktop e no terminal.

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
