<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
    <img alt="OpenCode Teams" width="502" src=".github/assets/logo-light.svg">
  </picture>
</h1>

<p align="center"><strong>在一台电脑上开始对话，在另一台上接着聊。</strong></p>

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
> **Teams 还是一个研究中的想法：目前没有任何可安装的内容。** 本页说明的是它打算做什么，而不是它已经能做什么。

一个面向 OpenCode 的非官方插件，尚未开发：你标记一个对话，关闭 OpenCode，再在另一台电脑上打开 OpenCode 时，对话已是最新。你没有标记的内容绝不会离开它所在的电脑。

## 问题

OpenCode 把每个对话保存在进行对话的那台电脑上。要在家里继续办公室里开始的工作，目前只能手动导出再导入，或者把一切重新向智能体解释一遍。回到原来的电脑更麻烦：OpenCode 不会更新已经存在的对话。

## 设想的使用方式

<table>
<tr>
<td width="50%">

**1 · 标记**<br>
选择你希望两台电脑上都有的对话。新对话默认不标记。

</td>
<td width="50%">

**2 · 离开**<br>
关闭 OpenCode。对话保存好之后，这台电脑可以一直关机。

</td>
</tr>
<tr>
<td width="50%">

**3 · 继续**<br>
在另一台电脑上打开 OpenCode。对话就在那里，智能体也知道之前说过什么。

</td>
<td width="50%">

**4 · 回来**<br>
再次在第一台电脑上打开 OpenCode。你在别处做的内容已经在那里了。

</td>
</tr>
</table>

- **你只需打开 OpenCode。** 无需移动文件，也无需点击按钮。
- **仍然是 OpenCode 平常的聊天界面。** 最新的对话会出现在列表中原来的位置。之前的对话会被归档，绝不删除。
- **如果你在两台电脑上都写了内容，** 两个版本都会保留，Teams 会告诉你。
- **以后，与他人一起使用。** 把对话交给同事，由对方在自己的项目副本上继续，是之后的事。

<details>
<summary><strong>为什么要归档之前的对话</strong></summary>

OpenCode 可以[导出和导入](https://opencode.ai/docs/build/api/)对话（仍是实验性功能），但会[拒绝导入已经存在的对话](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/session/transfer.ts)。有人请求支持就地更新，该请求已[以“不在计划内”关闭](https://github.com/anomalyco/opencode/issues/54004)。官方回复给出两种办法：连接到共享的 OpenCode 服务器，或作为新对话导入。

使用共享服务器时，智能体处理的是那台服务器上的文件，而不是你面前这台电脑上的文件。因此 Teams 会选择另一种办法：把新内容作为另一个对话导入，确认完整之后，才归档之前的对话。

这样做有代价：指向之前对话的链接不会通向新对话，归档的对话也会越积越多。

</details>

## 哪些内容会留在你的电脑上

- **所有你没有标记的对话。** 标记一个对话不会暴露其他对话。
- **你的项目及其 Git。** 每台电脑都有自己的副本，仍像现在一样由你保持更新。
- **你的权限和密钥。** 你在一台电脑上允许过的操作，在另一台上会重新询问。
- **进行中的工作。** 正在运行的命令或写到一半的回答会留在开始的地方。

接收对话不会执行任何操作：不运行命令，不调用工具，也不向模型发送请求。

> [!WARNING]
> 被标记的对话会连同其中说过的内容一起传送。这可能包括代码片段、路径或你粘贴过的密钥。

## 对话会保存在哪里

首先，保存在你自己的 GitHub 仓库中：无需搭建服务器，另一台电脑关机时也能访问。以后可由你选择，例如 NAS、网络文件夹或 VPS。

<details>
<summary><strong>保存在仓库中意味着什么</strong></summary>

- 任何能打开该仓库的人都能读取其中的所有对话。若只想分享其中一部分，就需要另一个仓库，或者加密。
- Git 会保留你删除的内容：不小心写进对话的密钥仍会留在历史记录里。

这两点如何处理尚待决定，而且必须在用 Teams 处理真实对话之前决定。

</details>

<a id="status"></a>

## 目前进展

这个想法正在研究中。目前所知来自阅读 OpenCode 2.7.0 的公开文档和代码：还没有做过任何实际测试。

首先要用虚构的对话验证：一个对话往返之后是否保留全部上下文，以及插件能否在 OpenCode 打开时自行更新它。如果不能，这个想法就会改变，本页也会如实说明。

<details>
<summary><strong>还不清楚的事</strong></summary>

- 对于 OpenCode 压缩过的长对话、带附件的对话或换用其他模型的情况，智能体在另一台电脑上收到的内容是否相同。
- 插件如何导出和导入：[服务器插件文档](https://opencode.ai/docs/build/plugins/server/)没有把它列入插件可对会话执行的操作。
- 在你没有另行指定时应排除哪些内容，例如附件和工具输出。
- 在 Linux、macOS 和 Windows 上，如何在 OpenCode Desktop 和终端中标记对话，并看到它已是最新。

</details>

你在多台电脑上工作吗？[说说你现在是怎么做的](https://github.com/itsfinidi/opencode-teams/discussions)：这有助于决定什么才重要。

其他语言的指南未经母语者审校；欢迎指正。

## 项目

[更新日志](CHANGELOG.md) · [问题反馈](https://github.com/itsfinidi/opencode-teams/issues/new/choose) · [讨论](https://github.com/itsfinidi/opencode-teams/discussions) · [参与贡献](CONTRIBUTING.md) · [安全](SECURITY.md) · [MIT 许可证](LICENSE)

[![Contributors](https://contrib.rocks/image?repo=itsfinidi/opencode-teams)](https://github.com/itsfinidi/opencode-teams/graphs/contributors)

<details>
<summary><strong>动态</strong></summary>

[提交记录](https://github.com/itsfinidi/opencode-teams/commits/main/) · [Pulse](https://github.com/itsfinidi/opencode-teams/pulse) · [★](https://github.com/itsfinidi/opencode-teams/stargazers)

[![Star History](https://api.star-history.com/svg?repos=itsfinidi/opencode-teams&type=Date)](https://star-history.com/#itsfinidi/opencode-teams&Date)

</details>
