<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
    <img alt="OpenCode Teams" width="502" src=".github/assets/logo-light.svg">
  </picture>
</h1>

<p align="center"><strong>Empieza una conversación en un ordenador. Sigue con ella en el otro.</strong></p>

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
> **Teams es una idea en estudio: todavía no hay nada que instalar.** Esta página cuenta lo que se quiere que haga, no lo que hace.

Un plugin no oficial para OpenCode, aún por construir: marcarías una conversación, cerrarías OpenCode y la encontrarías al día al abrir OpenCode en tu otro ordenador. Lo que no marques nunca saldría del ordenador en el que está.

## El problema

OpenCode guarda cada conversación en el ordenador donde la tuviste. Para seguir en casa con lo que empezaste en la oficina, hoy la exportas y la importas a mano, o se lo explicas todo otra vez al agente. Volver es aún más difícil: OpenCode no actualiza una conversación que ya está ahí.

## Cómo se quiere que funcione

<table>
<tr>
<td width="50%">

**1 · Márcala**<br>
Elige la conversación que quieres en los dos ordenadores. Una nueva empieza sin marcar.

</td>
<td width="50%">

**2 · Vete**<br>
Cierra OpenCode. Cuando la conversación está guardada, ese ordenador puede quedarse apagado.

</td>
</tr>
<tr>
<td width="50%">

**3 · Sigue**<br>
Abre OpenCode en el otro ordenador. La conversación está ahí, y el agente sabe lo que se dijo.

</td>
<td width="50%">

**4 · Vuelve**<br>
Abre otra vez OpenCode en el primero. Lo que hiciste fuera ya está ahí.

</td>
</tr>
</table>

- **Solo abres OpenCode.** Sin archivos que mover ni botones que pulsar.
- **Sigue siendo el chat de siempre de OpenCode.** La conversación al día ocupa su sitio en tu lista. La anterior se archiva, nunca se borra.
- **Si escribiste en los dos ordenadores,** se conservan las dos versiones y Teams te avisa.
- **Más adelante, con otras personas.** Pasar una conversación a alguien de tu equipo, que sigue desde su propia copia del proyecto, viene después.

<details>
<summary><strong>Por qué se archivaría la conversación anterior</strong></summary>

OpenCode puede [exportar e importar](https://opencode.ai/docs/build/api/) una conversación, aún como función experimental, pero [se niega a importar una que ya está ahí](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/session/transfer.ts). Una petición para actualizarla sin crear otra se [cerró como no prevista](https://github.com/anomalyco/opencode/issues/54004). La respuesta propone dos caminos: conectarse a un servidor de OpenCode compartido, o importarla como conversación nueva.

Con un servidor compartido, el agente trabaja con los archivos de ese servidor, no con los del ordenador que tienes delante. Por eso Teams tomaría el otro camino: traer lo nuevo como otra conversación, revisar que no falta nada y archivar la anterior solo después.

Tiene un precio: un enlace a la conversación anterior seguirá abriendo esa, y cada vuelta deja una archivada más.

</details>

## Qué se quedaría en tu ordenador

- **Todas las conversaciones que no hayas marcado.** Marcar una no da acceso a las demás.
- **Tu proyecto y su Git.** Cada ordenador tiene su propia copia, y la mantienes al día como ahora.
- **Tus permisos y tus claves.** Lo que permitiste en un ordenador se vuelve a preguntar en el otro.
- **El trabajo a medias.** Un comando en marcha o una respuesta a medio escribir se quedan donde empezaron.

Recibir una conversación no ejecutaría nada: ni comandos, ni herramientas, ni peticiones a un modelo.

> [!WARNING]
> Una conversación marcada viaja con lo que se dijo en ella. Eso puede incluir trozos de código, rutas o una clave que pegaste.

## Dónde se guardarían las conversaciones

Primero, en repositorios privados de GitHub tuyos: no hay que montar ningún servidor, y están disponibles cuando tu otro ordenador está apagado. Después, donde tú elijas, como un NAS, una carpeta de red o un VPS.

<details>
<summary><strong>Qué supone guardarlas en repositorios</strong></summary>

- Tus conversaciones irían en un repositorio, y cada una que compartas, en otro solo para ella. Quien invites leería esa conversación y nada más de lo tuyo.
- El texto no iría cifrado, al menos al principio: quien pueda abrir un repositorio puede leer todo lo que contiene.
- Git conserva lo que borras: una clave que se coló en una conversación seguiría en el historial.

Ninguna de las formas de dejar cosas fuera que se han probado impide que salga una clave escrita en un mensaje y, a la vez, permite continuar. Tendrías que mirar qué dice una conversación antes de marcarla.

</details>

<a id="status"></a>

## En qué punto está

La idea está en estudio y se están escribiendo sus primeras piezas. Lo que sigue se vio [en un laboratorio](dev/lab/), con un plugin hecho solo para eso, conversaciones inventadas y un modelo simulado, en OpenCode 2.7.0 y Linux. Dos perfiles separados en la misma máquina hacían de los dos ordenadores.

- **Ida y vuelta.** Con solo abrir OpenCode, escribir y cerrarlo, una conversación pasó al otro perfil y volvió al día. El modelo recibió todo lo decidido, una sola vez y en orden. Las primeras piezas de Teams también lo hicieron, a través de un repositorio de Git en el mismo disco.
- **Lo que no se marcó se quedó.** No había nada de esas conversaciones en el sitio que compartían los dos.
- **Recibir no ejecutó nada.** Ni herramientas ni peticiones al modelo, y tampoco llegaron permisos.
- **No se perdió nada.** Al matar OpenCode a medias, terminó la siguiente vez que se abrió. Cuando se había escrito en los dos, quedaron las dos versiones, enteras.

<details>
<summary><strong>Qué límites se han visto</strong></summary>

- Solo recibe al abrir OpenCode. Si se queda abierto en los dos ordenadores y escribes en ambos, acabas con dos versiones.
- Si OpenCode se cierra en mitad de una respuesta, la continúa por su cuenta la próxima vez que arranca, aunque la conversación haya seguido en otro sitio.
- Las sesiones hijas no viajan, solo lo que contestaron.
- Si el otro ordenador no tiene el mismo modelo, hay que elegir otro.
- Todo se apoya en exportar e importar, una función experimental de OpenCode que podría cambiar.

</details>

<details>
<summary><strong>Qué no se sabe todavía</strong></summary>

- Cómo funciona con GitHub, a través de una red y entre dos ordenadores de verdad.
- Cómo funciona con OpenCode en macOS y Windows.
- Cómo funciona en OpenCode pasar una conversación a otra persona: hasta ahora solo se ha probado con uno simulado.
- Qué dejar fuera si no dices lo contrario, como los adjuntos y la salida de las herramientas.
- Cómo marcarías una conversación y verías que está al día, en OpenCode Desktop y en la terminal.

</details>

¿Trabajas en más de un ordenador? [Cuenta cómo lo haces hoy](https://github.com/itsfinidi/opencode-teams/discussions): ayuda a decidir qué importa.

Las guías en otros idiomas se tradujeron sin la revisión de un hablante nativo; se agradecen las correcciones.

## Proyecto

[Cambios](CHANGELOG.md) · [Incidencias](https://github.com/itsfinidi/opencode-teams/issues/new/choose) · [Conversaciones](https://github.com/itsfinidi/opencode-teams/discussions) · [Colaborar](CONTRIBUTING.md) · [Seguridad](SECURITY.md) · [Licencia MIT](LICENSE)

[![Contributors](https://contrib.rocks/image?repo=itsfinidi/opencode-teams)](https://github.com/itsfinidi/opencode-teams/graphs/contributors)

<details>
<summary><strong>Actividad</strong></summary>

[Commits](https://github.com/itsfinidi/opencode-teams/commits/main/) · [Pulso](https://github.com/itsfinidi/opencode-teams/pulse) · [★](https://github.com/itsfinidi/opencode-teams/stargazers)

[![Star History](https://api.star-history.com/svg?repos=itsfinidi/opencode-teams&type=Date)](https://star-history.com/#itsfinidi/opencode-teams&Date)

</details>
