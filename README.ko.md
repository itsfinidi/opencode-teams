<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
    <img alt="OpenCode Teams" width="502" src=".github/assets/logo-light.svg">
  </picture>
</h1>

<p align="center"><strong>한 컴퓨터에서 대화를 시작하고, 다른 컴퓨터에서 이어 가세요.</strong></p>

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
> **Teams는 검토 중인 아이디어입니다. 아직 설치할 수 있는 것은 없습니다.** 이 페이지는 지금 하는 일이 아니라 앞으로 하려는 일을 설명합니다.

OpenCode를 위한 비공식 플러그인으로, 아직 만들어지지 않았습니다. 대화에 표시를 하고 OpenCode를 닫은 뒤 다른 컴퓨터에서 OpenCode를 열면 그 대화가 최신 상태로 있게 하려는 것입니다. 표시하지 않은 것은 지금 있는 컴퓨터를 절대 벗어나지 않습니다.

## 문제

OpenCode는 각 대화를 그 대화를 나눈 컴퓨터에 보관합니다. 사무실에서 시작한 일을 집에서 이어 가려면 지금은 직접 내보내고 가져오거나, 에이전트에게 모든 것을 다시 설명해야 합니다. 돌아오는 것은 더 어렵습니다. OpenCode는 이미 있는 대화를 업데이트하지 않습니다.

## 작동 방식 구상

<table>
<tr>
<td width="50%">

**1 · 표시하기**<br>
두 컴퓨터에서 모두 쓰고 싶은 대화를 고릅니다. 새 대화에는 표시가 없습니다.

</td>
<td width="50%">

**2 · 떠나기**<br>
OpenCode를 닫습니다. 대화가 저장된 뒤에는 그 컴퓨터를 꺼 두어도 됩니다.

</td>
</tr>
<tr>
<td width="50%">

**3 · 이어 가기**<br>
다른 컴퓨터에서 OpenCode를 엽니다. 대화가 그대로 있고, 에이전트는 오간 이야기를 알고 있습니다.

</td>
<td width="50%">

**4 · 돌아오기**<br>
첫 번째 컴퓨터에서 OpenCode를 다시 엽니다. 밖에서 한 일이 이미 들어와 있습니다.

</td>
</tr>
</table>

- **OpenCode를 열기만 하면 됩니다.** 옮길 파일도, 누를 버튼도 없습니다.
- **평소 쓰던 OpenCode 채팅 그대로입니다.** 최신 대화가 목록에서 제자리를 차지합니다. 이전 대화는 보관되며 절대 삭제되지 않습니다.
- **두 컴퓨터에서 모두 글을 썼다면** 두 버전을 모두 남기고 Teams가 알려 줍니다.
- **나중에는 다른 사람과도.** 동료에게 대화를 넘겨 각자의 프로젝트 사본에서 이어 가게 하는 것은 그다음입니다.

<details>
<summary><strong>이전 대화를 보관하는 이유</strong></summary>

OpenCode는 대화를 [내보내고 가져올](https://opencode.ai/docs/build/api/) 수 있지만(아직 실험적 기능입니다), [이미 있는 대화는 가져오기를 거부합니다](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/session/transfer.ts). 제자리에서 업데이트하게 해 달라는 요청은 [계획에 없음으로 닫혔습니다](https://github.com/anomalyco/opencode/issues/54004). 답변은 두 가지 방법을 제안합니다. 공유 OpenCode 서버에 연결하거나, 새 대화로 가져오는 것입니다.

공유 서버를 쓰면 에이전트는 눈앞의 컴퓨터가 아니라 그 서버의 파일로 작업합니다. 그래서 Teams는 다른 방법을 택하려 합니다. 새로운 내용을 별도의 대화로 가져오고, 빠진 것이 없는지 확인한 다음에야 이전 대화를 보관합니다.

대가도 있습니다. 이전 대화로 가는 링크는 새 대화로 이어지지 않고, 보관된 대화는 계속 쌓입니다.

</details>

## 컴퓨터에 남는 것

- **표시하지 않은 모든 대화.** 하나에 표시해도 나머지는 드러나지 않습니다.
- **프로젝트와 그 Git.** 컴퓨터마다 자체 사본이 있으며, 지금처럼 직접 최신으로 유지합니다.
- **권한과 키.** 한 컴퓨터에서 허용한 것도 다른 컴퓨터에서는 다시 묻습니다.
- **진행 중인 작업.** 실행 중인 명령이나 쓰다 만 답변은 시작된 곳에 남습니다.

대화를 받아도 아무것도 실행되지 않습니다. 명령도, 도구도, 모델에 보내는 요청도 없습니다.

> [!WARNING]
> 표시한 대화는 그 안에서 오간 내용과 함께 이동합니다. 코드 조각, 경로, 붙여 넣은 키가 포함될 수 있습니다.

## 대화를 보관할 곳

처음에는 본인의 GitHub 저장소입니다. 서버를 마련할 필요가 없고, 다른 컴퓨터가 꺼져 있어도 쓸 수 있습니다. 나중에는 NAS, 네트워크 폴더, VPS 등 원하는 곳을 고를 수 있게 하려 합니다.

<details>
<summary><strong>저장소에 보관한다는 것의 의미</strong></summary>

- 저장소를 열 수 있는 사람은 그 안의 모든 대화를 읽을 수 있습니다. 일부만 공유하려면 다른 저장소나 암호화가 필요합니다.
- Git은 삭제한 것도 간직합니다. 대화에 섞여 들어간 키는 기록에 계속 남습니다.

이 두 가지를 어떻게 다룰지는 아직 정하지 않았으며, 실제 대화에 Teams를 쓰기 전에 정해야 합니다.

</details>

<a id="status"></a>

## 현재 상태

아이디어를 검토하는 중입니다. 지금 아는 것은 OpenCode 2.7.0의 공개 문서와 코드를 읽어 얻은 것이며, 아직 아무것도 시험해 보지 않았습니다.

먼저 지어낸 대화로 확인할 것은 대화가 오가는 동안 맥락을 모두 유지하는지, 그리고 OpenCode가 열릴 때 플러그인이 스스로 대화를 최신으로 만들 수 있는지입니다. 할 수 없다면 아이디어를 바꾸고 이 페이지에 밝히겠습니다.

<details>
<summary><strong>아직 모르는 것</strong></summary>

- OpenCode가 압축한 긴 대화, 첨부 파일이 있는 대화, 다른 모델을 쓰는 경우에 에이전트가 다른 컴퓨터에서도 같은 내용을 받는지.
- 플러그인이 어떻게 내보내고 가져올지. [서버 플러그인 문서](https://opencode.ai/docs/build/plugins/server/)는 세션으로 할 수 있는 일에 이것을 포함하지 않습니다.
- 따로 지정하지 않을 때 무엇을 뺄지. 예를 들어 첨부 파일과 도구 출력입니다.
- Linux, macOS, Windows의 OpenCode Desktop과 터미널에서 대화에 어떻게 표시하고 최신 상태인지 어떻게 확인할지.

</details>

컴퓨터를 두 대 이상 쓰시나요? [지금 어떻게 하고 있는지 알려 주세요](https://github.com/itsfinidi/opencode-teams/discussions). 무엇이 중요한지 정하는 데 도움이 됩니다.

다른 언어의 가이드는 원어민의 검토 없이 번역했습니다. 수정 제안을 환영합니다.

## 프로젝트

[변경 기록](CHANGELOG.md) · [이슈](https://github.com/itsfinidi/opencode-teams/issues/new/choose) · [토론](https://github.com/itsfinidi/opencode-teams/discussions) · [기여하기](CONTRIBUTING.md) · [보안](SECURITY.md) · [MIT 라이선스](LICENSE)

[![Contributors](https://contrib.rocks/image?repo=itsfinidi/opencode-teams)](https://github.com/itsfinidi/opencode-teams/graphs/contributors)

<details>
<summary><strong>활동</strong></summary>

[커밋](https://github.com/itsfinidi/opencode-teams/commits/main/) · [Pulse](https://github.com/itsfinidi/opencode-teams/pulse) · [★](https://github.com/itsfinidi/opencode-teams/stargazers)

[![Star History](https://api.star-history.com/svg?repos=itsfinidi/opencode-teams&type=Date)](https://star-history.com/#itsfinidi/opencode-teams&Date)

</details>
