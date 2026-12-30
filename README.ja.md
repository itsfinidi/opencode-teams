<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
    <img alt="OpenCode Teams" width="502" src=".github/assets/logo-light.svg">
  </picture>
</h1>

<p align="center"><strong>1 台のコンピューターで会話を始めて、もう 1 台で続ける。</strong></p>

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
> **Teams は検討中のアイデアです。インストールできるものはまだありません。** このページに書かれているのは、目指している動作であり、今できることではありません。

OpenCode のための非公式プラグインで、開発はこれからです。会話に印を付けて OpenCode を閉じ、もう 1 台のコンピューターで OpenCode を開くと、その会話が最新の状態で見つかる、というものです。印を付けていないものが、今あるコンピューターの外に出ることはありません。

## 課題

OpenCode は、会話をしたコンピューターにその会話を保存します。職場で始めたことを自宅で続けるには、今は手作業でエクスポートしてインポートするか、エージェントにすべてを説明し直すしかありません。戻るときはさらに大変です。OpenCode は、すでにある会話を更新しません。

## 目指している使い方

<table>
<tr>
<td width="50%">

**1 · 印を付ける**<br>
両方のコンピューターで使いたい会話を選びます。新しい会話には印が付いていません。

</td>
<td width="50%">

**2 · 離れる**<br>
OpenCode を閉じます。会話が保存されたら、そのコンピューターの電源は切ったままでかまいません。

</td>
</tr>
<tr>
<td width="50%">

**3 · 続ける**<br>
もう 1 台のコンピューターで OpenCode を開きます。会話はそこにあり、エージェントはそれまでの内容を知っています。

</td>
<td width="50%">

**4 · 戻る**<br>
最初のコンピューターで OpenCode をもう一度開きます。離れていた間にしたことは、もうそこにあります。

</td>
</tr>
</table>

- **することは OpenCode を開くだけ。** ファイルの移動もボタン操作もありません。
- **いつもの OpenCode のチャットのまま。** 最新の会話が一覧のその場所に入ります。前の会話はアーカイブされ、削除されることはありません。
- **両方のコンピューターで書いた場合は、** 両方の版が残り、Teams がそれを知らせます。
- **いずれは、ほかの人とも。** 同僚に会話を渡し、その人が自分のプロジェクトのコピーで続けられるようにするのは、その後です。

<details>
<summary><strong>前の会話をアーカイブする理由</strong></summary>

OpenCode は会話を[エクスポートおよびインポート](https://opencode.ai/docs/build/api/)できますが（まだ実験的な機能です）、[すでにある会話のインポートは拒否します](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/session/transfer.ts)。その場で更新できるようにする要望は、[予定なしとしてクローズされました](https://github.com/anomalyco/opencode/issues/54004)。回答では 2 つの方法が示されています。共有の OpenCode サーバーに接続するか、新しい会話としてインポートするかです。

共有サーバーでは、エージェントが扱うのは目の前のコンピューターのファイルではなく、そのサーバーのファイルです。そのため Teams はもう一方の方法を取ります。新しい内容を別の会話としてインポートし、欠けがないことを確かめてから、前の会話をアーカイブします。

代償もあります。前の会話へのリンクは新しい会話にはつながらず、アーカイブされた会話はたまっていきます。

</details>

## コンピューターに残るもの

- **印を付けていないすべての会話。** 1 つに印を付けても、ほかの会話は知られません。
- **プロジェクトとその Git。** 各コンピューターに自分のコピーがあり、今と同じように自分で最新に保ちます。
- **許可とキー。** 一方で許可したことも、もう一方では改めて尋ねられます。
- **進行中の作業。** 実行中のコマンドや書きかけの回答は、始まった場所に残ります。

会話を受け取っても、何も実行されません。コマンドもツールも動かず、モデルへのリクエストも送られません。

> [!WARNING]
> 印を付けた会話は、そこで話された内容ごと送られます。コードの断片、パス、貼り付けたキーが含まれることもあります。

## 会話の保存先

最初は、自分の GitHub リポジトリです。サーバーを用意する必要がなく、もう 1 台の電源が切れていても使えます。その後は、NAS、ネットワークフォルダー、VPS など、好きな場所を選べるようにします。

<details>
<summary><strong>リポジトリに保存するということ</strong></summary>

- リポジトリを開ける人は、その中のすべての会話を読めます。一部だけを共有するには、別のリポジトリか暗号化が必要です。
- Git は削除したものも保持します。会話に紛れ込んだキーは、履歴に残り続けます。

この 2 つへの対処はまだ決まっていません。実際の会話で Teams を使う前に決める必要があります。

</details>

<a id="status"></a>

## 現在の状況

このアイデアは検討中です。わかっていることは、OpenCode 2.7.0 の公開ドキュメントとコードを読んで得たもので、まだ何も試していません。

最初に架空の会話で確かめるのは、行きと帰りで会話の文脈がすべて保たれるか、そして OpenCode を開いたときにプラグインが自力で会話を最新にできるかです。できなければアイデアを変え、このページでそう伝えます。

<details>
<summary><strong>まだわかっていないこと</strong></summary>

- OpenCode が圧縮した長い会話、添付ファイルのある会話、別のモデルを使う場合に、もう 1 台でもエージェントが同じ内容を受け取るか。
- プラグインがどうやってエクスポートとインポートをするか。[サーバープラグインのドキュメント](https://opencode.ai/docs/build/plugins/server/)では、セッションに対してできることの中に挙げられていません。
- 特に指定がないときに何を除くか。たとえば添付ファイルやツールの出力です。
- Linux、macOS、Windows の OpenCode Desktop とターミナルで、どうやって会話に印を付け、最新であることを確かめるか。

</details>

複数のコンピューターで作業していますか？[今どうしているかを教えてください](https://github.com/itsfinidi/opencode-teams/discussions)。何が大切かを決める助けになります。

ほかの言語のガイドは、母語話者の確認を受けずに翻訳しました。修正を歓迎します。

## プロジェクト

[変更履歴](CHANGELOG.md) · [Issues](https://github.com/itsfinidi/opencode-teams/issues/new/choose) · [ディスカッション](https://github.com/itsfinidi/opencode-teams/discussions) · [貢献](CONTRIBUTING.md) · [セキュリティ](SECURITY.md) · [MIT ライセンス](LICENSE)

[![Contributors](https://contrib.rocks/image?repo=itsfinidi/opencode-teams)](https://github.com/itsfinidi/opencode-teams/graphs/contributors)

<details>
<summary><strong>アクティビティ</strong></summary>

[コミット](https://github.com/itsfinidi/opencode-teams/commits/main/) · [Pulse](https://github.com/itsfinidi/opencode-teams/pulse) · [★](https://github.com/itsfinidi/opencode-teams/stargazers)

[![Star History](https://api.star-history.com/svg?repos=itsfinidi/opencode-teams&type=Date)](https://star-history.com/#itsfinidi/opencode-teams&Date)

</details>
