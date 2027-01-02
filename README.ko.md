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

처음에는 본인의 GitHub 비공개 저장소입니다. 서버를 마련할 필요가 없고, 다른 컴퓨터가 꺼져 있어도 쓸 수 있습니다. 나중에는 NAS, 네트워크 폴더, VPS 등 원하는 곳을 고를 수 있게 하려 합니다.

<details>
<summary><strong>저장소에 보관한다는 것의 의미</strong></summary>

- 내 대화는 저장소 하나에 모으고, 공유하는 대화는 각각 별도의 저장소에 둡니다. 초대받은 사람은 그 대화만 읽을 수 있고 다른 것은 읽을 수 없습니다.
- 적어도 처음에는 텍스트를 암호화하지 않습니다. 저장소를 열 수 있는 사람은 그 안의 모든 것을 읽을 수 있습니다.
- Git은 삭제한 것도 간직합니다. 대화에 섞여 들어간 키는 기록에 계속 남습니다.

지금까지 시험한 제외 방법 중에는 메시지에 적힌 키가 나가는 것을 막으면서 대화도 이어 갈 수 있게 해 주는 것이 없었습니다. 표시하기 전에 대화에 무슨 내용이 있는지 직접 살펴봐야 합니다.

</details>

<a id="status"></a>

## 현재 상태

아이디어를 검토하면서 첫 부분들을 작성하는 중입니다. 아래 내용은 [실험 환경](dev/lab/)에서 확인한 것으로, 실험용으로만 만든 플러그인과 지어낸 대화, 가짜 모델을 사용해 OpenCode 2.7.0과 Linux에서 진행했습니다. 같은 컴퓨터에 있는 별개의 프로필 두 개가 컴퓨터 두 대를 대신했습니다.

- **갔다가 돌아오기.** OpenCode를 열고, 쓰고, 닫기만 했는데 대화가 다른 프로필로 넘어갔다가 최신 상태로 돌아왔습니다. 모델은 그때까지 정한 것을 모두 한 번씩, 순서대로 받았습니다. Teams의 첫 부분들도 같은 디스크에 있는 Git 저장소를 거쳐 같은 일을 해냈습니다.
- **표시하지 않은 것은 그대로 남았습니다.** 양쪽이 함께 쓰는 곳에 그 대화들의 내용은 전혀 없었습니다.
- **받을 때 아무것도 실행되지 않았습니다.** 도구도, 모델에 보내는 요청도 없었고, 권한도 따라오지 않았습니다.
- **잃어버린 것은 없었습니다.** OpenCode를 중간에 강제로 종료해도 다음에 열 때 나머지를 마쳤습니다. 양쪽에서 모두 썼을 때는 두 버전이 온전히 남았습니다.

<details>
<summary><strong>확인된 한계</strong></summary>

- OpenCode를 열 때만 받습니다. 두 컴퓨터에서 모두 열어 둔 채 양쪽에서 쓰면 버전이 두 개가 됩니다.
- 답변 도중에 OpenCode가 닫히면, 대화가 다른 곳에서 이어졌더라도 다음에 시작할 때 스스로 그 답변을 계속합니다.
- 하위 세션은 이동하지 않고, 그 세션이 답한 내용만 이동합니다.
- 다른 컴퓨터에 같은 모델이 없으면 다른 모델을 골라야 합니다.
- 모든 것이 내보내기와 가져오기에 의존합니다. 이는 OpenCode의 실험적 기능이며 바뀔 수 있습니다.

</details>

<details>
<summary><strong>아직 모르는 것</strong></summary>

- GitHub에서, 네트워크를 거쳐, 실제 컴퓨터 두 대 사이에서 어떻게 작동할지.
- macOS와 Windows의 OpenCode에서 어떻게 작동할지.
- OpenCode에서 대화를 다른 사람에게 넘기는 것이 어떻게 작동할지. 지금까지는 가상의 OpenCode로만 시험했습니다.
- 따로 지정하지 않을 때 무엇을 뺄지. 예를 들어 첨부 파일과 도구 출력입니다.
- OpenCode Desktop과 터미널에서 대화에 어떻게 표시하고 최신 상태인지 어떻게 확인할지.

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
