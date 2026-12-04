<p align="center">
  <img src="docs/assets/readme/banner.webp" width="880" alt="Positronic. More science. Less busywork. Connected scientific intelligence.">
</p>

<p align="center">
  <a href="README.md">English</a>
  &nbsp;·&nbsp;
  <a href="README.br.md">Português</a>
  &nbsp;·&nbsp;
  <strong>Español</strong>
  &nbsp;·&nbsp;
  <a href="docs/README.md">Documentación</a>
  &nbsp;·&nbsp;
  <a href="LICENSE">MIT</a>
</p>

Positronic es un agente persistente para Linux, hecho para equipos de investigación y desarrollo. Reúne proyectos, herramientas autorizadas, procedimientos reutilizables y el registro del trabajo. La decisión científica sigue en manos de quien conduce la investigación.

La interfaz de terminal se conecta a la instancia configurada de `opencode serve`. Ese servidor es la autoridad de las sesiones y de los servicios Positronic. La pantalla de abajo es una captura de desarrollo, lista para recibir una solicitud.

<p align="center">
  <img src="docs/assets/readme/launcher.webp" width="880" alt="Terminal de Positronic con el campo de solicitud vacío.">
</p>

## Hecho para que el trabajo deje de dispersarse

Documentos, datos, scripts, protocolos y decisiones de un laboratorio suelen vivir separados. Positronic es la capa operativa que los coloca en el contexto de un proyecto, con una persona en los dos extremos: el equipo define los límites y el equipo revisa el resultado.

<table>
  <tr>
    <td width="33%" align="center" valign="top">
      <img src="docs/assets/readme/icon-connections.png" width="84" alt="Tres nodos conectados."><br><br>
      <strong>Capacidad</strong><br>
      <sub>Proyectos, archivos y las herramientas que el equipo autoriza comparten el mismo contexto de trabajo.</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <img src="docs/assets/readme/icon-modularity.png" width="84" alt="Una cuadrícula de módulos con un nodo en foco."><br><br>
      <strong>Método</strong><br>
      <sub>Los procedimientos reutilizables son skills. Una skill propuesta espera revisión humana.</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <img src="docs/assets/readme/icon-knowledge.png" width="84" alt="Un grafo de conocimiento pequeño."><br><br>
      <strong>Continuidad</strong><br>
      <sub>El journal registra el trabajo. La memoria global guarda evidencia autorizada, con alcance y procedencia.</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/assets/readme/fragmentado.webp" width="880" alt="Dibujo conceptual: recursos de I+D dispersos junto a los mismos recursos unidos por el contexto del proyecto, con revisión humana.">
</p>

<p align="center"><sub>Dibujo conceptual. Propone una forma de coordinar el trabajo. No es una captura de la aplicación.</sub></p>

## Qué contiene este repositorio

La guía de build e instalación nativa está dirigida a Linux x86-64. Los servidores MCP gestionados corren en Docker. Una instalación nativa puede funcionar sin Docker cuando no hay dependencia de MCP en Docker ni un estado pendiente de propiedad Docker. La disponibilidad de cada función depende de la versión instalada, de la configuración y de los permisos.

- **Proyectos e identidad.** Un registro y un navegador eligen el proyecto de la sesión. Las instrucciones globales y la cápsula del proyecto llevan el contexto y la política.
- **Journal, memoria y Dream.** El journal registra notas. La memoria global guarda y recupera evidencia. Dream es la consolidación opcional de fuentes autorizadas.
- **Objetivos y rutinas.** Un objetivo pertenece a una sesión. Las tareas programadas persisten trabajo para más tarde. El heartbeat, opcional, repite una instrucción en su propia sesión global.
- **Skills.** Skill Workshop deja los cambios en revisión hasta que un operador los publica.
- **Herramientas conectadas.** Los servidores MCP gestionados exponen herramientas mediante un catálogo y un ciclo de vida, con controles separados para operaciones en el host y para la política.

<p align="center">
  <img src="docs/assets/readme/journal.webp" width="880" alt="Journal Navigator con la lista de notas y el contenido de la nota seleccionada.">
</p>

<p align="center"><sub>Journal Navigator en una versión de desarrollo. Lo que una instalación conserva depende de la configuración. La pantalla no establece una auditoría externa.</sub></p>

La documentación de referencia está en inglés. [Proyectos](docs/reference/capabilities/projects/README.md) · [Journal, memoria y Dream](docs/reference/capabilities/memory/README.md) · [Objetivos, agendas y heartbeat](docs/reference/capabilities/automation/README.md) · [Skills](docs/reference/capabilities/skills/README.md) · [Runtime y MCP](docs/reference/capabilities/runtime/README.md)

## La forma del trabajo

El equipo define el contexto. Los módulos ayudan a organizar la ejecución. Las científicas y los científicos validan. El dibujo es la arquitectura conceptual del producto, en portugués, el primer idioma editorial. La [guía de arquitectura](docs/concepts/architecture.md) describe el sistema en ejecución, en inglés.

<p align="center">
  <img src="docs/assets/readme/arquitetura.webp" width="880" alt="Arquitectura conceptual: el equipo define límites, apps, skills y memoria contribuyen a una salida documentada, y el equipo revisa la decisión.">
</p>

Una skill sigue un camino explícito. Propuesta, revisión humana, verificación prevista, aprobación humana y uso condicionado. Las compuertas del dibujo describen la gobernanza prevista.

<p align="center">
  <img src="docs/assets/readme/skills.webp" width="880" alt="Camino conceptual de una skill, de la propuesta a la revisión humana, la prueba prevista, la aprobación humana y el uso condicionado.">
</p>

Un resultado que vale la pena guardar puede seguirse desde la fuente, pasando por la herramienta y el método, hasta los parámetros, la salida documentada y la lectura humana. El registro efectivo depende del flujo y del despliegue.

<p align="center">
  <img src="docs/assets/readme/rigor.webp" width="880" alt="Flujo conceptual de trazabilidad, desde la fuente y el método hasta los parámetros, la salida documentada y la revisión humana.">
</p>

## En distintos campos de la ciencia

El mismo agente puede orientarse a trabajos científicos distintos. Estas marcas son ejemplos. No forman un catálogo publicado de aplicaciones.

<table>
  <tr>
    <td width="25%" align="center">
      <img src="docs/assets/readme/icon-literature.png" width="84" alt="Dos documentos unidos por un nodo."><br><br>
      <strong>Literatura</strong>
    </td>
    <td width="25%" align="center">
      <img src="docs/assets/readme/icon-data.png" width="84" alt="Un campo de datos con una tendencia."><br><br>
      <strong>Datos</strong>
    </td>
    <td width="25%" align="center">
      <img src="docs/assets/readme/icon-planning.png" width="84" alt="Una cuadrícula de planificación."><br><br>
      <strong>Experimentos</strong>
    </td>
    <td width="25%" align="center">
      <img src="docs/assets/readme/icon-modeling.png" width="84" alt="Un modelo unido a un registro."><br><br>
      <strong>Modelado</strong>
    </td>
  </tr>
</table>

## En las máquinas del equipo

La distribución pública es gratuita, bajo la [licencia MIT](LICENSE). Los proveedores de modelos, la infraestructura y los servicios opcionales pueden tener un costo propio. El lugar donde viven los archivos y el lugar donde el modelo los procesa son decisiones separadas. Un modelo local o privado, cuando está configurado, mantiene el contenido científico fuera de un proveedor externo. Un proveedor remoto recibe lo que necesita para ejecutarse.

Lee el [modelo de operación y confianza](docs/concepts/security-and-trust.md) antes de exponer el servidor o de conceder acceso.

## Empezar

- [Requisitos](docs/getting-started/requirements.md)
- [Build e instalación desde el código](docs/getting-started/installation.md)
- [Primera sesión](docs/getting-started/first-session.md)
- [Configurar el agente](docs/guides/configuration.md)
- [Seguridad y confianza](docs/concepts/security-and-trust.md)

## Documentación y versión

- [Documentación pública](docs/README.md)
- [Inventario de interfaces](docs/reference/inventory.md)
- [Capacidades por dominio](docs/reference/capabilities/README.md)
- [Comandos de la TUI](docs/reference/slash-commands.md), [CLI](docs/reference/cli.md) y [APIs HTTP](docs/reference/api.md)
- [Recuperación OCI heredada](docs/legacy/docker-p6-recovery.md)

La **0.1.1** es el primer objetivo de lanzamiento público. Las notas describen los cambios preparados, el estado de la cualificación y la relación con OpenCode. El fork conserva un commit fijo de OpenCode y aplica backports selectivos. OpenCode v2.4.1 fue la referencia de la evaluación de refactorización de noviembre. La publicación del artefacto final 0.1.1 sigue pendiente. [Notas de la versión](docs/reference/realease/0.1.1.md)

## Desarrollo

El monorepo guarda la aplicación y los workspaces en `packages/`. El soporte de build y runtime vive en `positronic/`, los registros de desarrollo en `positronic/docs/` y la procedencia del upstream en `positronic/upstream/`. Usa Bun **1.4.2** para trabajar en este checkout.

[Contribución](CONTRIBUTING.md) · [Instrucciones para agentes](AGENTS.md) · [Guía de pruebas](TEST-GUIDE.md)

<details>
<summary>Cómo leer las figuras</summary>

<br>

El banner, los iconos y las tarjetas anchas son arte de marca y dibujos conceptuales del sistema visual de Positronic. El terminal y el Journal Navigator son capturas de la interfaz en desarrollo.

Las tarjetas conceptuales se identifican como conceptuales. Describen una forma prevista para el trabajo. El comportamiento de una instalación es el de esa versión, esa configuración y esos permisos. La [guía de arquitectura](docs/concepts/architecture.md) y la [referencia de capacidades](docs/reference/capabilities/README.md) son el lugar para comprobar un contrato.

</details>
