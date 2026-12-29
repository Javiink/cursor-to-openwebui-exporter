const sections = [
  {
    title: "Para qué sirve cada opción",
    body: (
      <>
        <p>
          <strong>Cargar chats</strong> pide a Cursor la lista de agentes y Projects de la cuenta dueña de la
          clave. <strong>Volver a cargar</strong> actualiza esa lista. La búsqueda filtra por nombre, id o
          Project. <strong>Marcar</strong> y <strong>Desmarcar</strong> actúan sobre lo que se ve en ese
          momento: todos los chats, o solo los resultados si hay una búsqueda.
        </p>
        <p>
          <strong>Guardar herramientas y razonamiento</strong> viene activada. Guarda, de los chats recientes,
          las llamadas a herramientas y el razonamiento. Cursor borra esos datos al poco tiempo, así que en
          chats antiguos no habrá nada que guardar. Quedan en <code>cursor-original/</code> y no aparecen en
          OpenWebUI.
        </p>
        <p>
          <strong>Descargar también los artefactos</strong> viene desactivada. Si la marcas, el ZIP incluye
          las capturas, los vídeos y los demás archivos que el agente guardó en su carpeta de artefactos,
          dentro de <code>artefactos/</code>. El ZIP puede ocupar mucho. Esos archivos no entran en el chat
          que importas en OpenWebUI.
        </p>
        <p>
          <strong>Exportar</strong> lee los chats marcados. <strong>Detener</strong> corta la exportación.
          Después puedes <strong>Continuar</strong> con los que faltan o <strong>Reintentar</strong> los que
          fallaron. <strong>Empezar de nuevo</strong> descarta el resultado y vuelve a exportar la selección
          actual.
        </p>
        <p>
          <strong>Descargar todo (ZIP)</strong> trae los chats, el original de Cursor y, si los pediste, los
          artefactos. <strong>Solo el JSON para importar</strong> baja únicamente los archivos que OpenWebUI
          puede importar.
        </p>
      </>
    ),
  },
  {
    title: "Procedimiento habitual",
    body: (
      <ol className="list-decimal space-y-2 pl-5">
        <li>Pulsa <strong>Cargar chats</strong> y espera a que termine la lista.</li>
        <li>
          Marca los chats que quieras. Para un Project, marca el coordinador y los agentes de ese Project si
          también los quieres.
        </li>
        <li>
          Deja las opciones como están, salvo que quieras los archivos de los artefactos en el ZIP.
        </li>
        <li>
          Pulsa <strong>Exportar</strong> y mantén esta pestaña abierta hasta el final. Si la cierras o la
          recargas, hay que empezar otra vez.
        </li>
        <li>
          Si Cursor pide esperar, la app muestra el tiempo y sigue sola. No hace falta pulsar nada.
        </li>
        <li>
          Descarga el ZIP o solo el JSON, e impórtalo en OpenWebUI como se explica más abajo.
        </li>
      </ol>
    ),
  },
  {
    title: "Importar en OpenWebUI",
    body: (
      <>
        <p>
          OpenWebUI añade los chats importados junto a los que ya tienes. Si importas el mismo archivo otra
          vez, los chats quedan duplicados. Usa una sola de estas vías.
        </p>
        <p>
          <strong>Todos los chats juntos.</strong> En OpenWebUI abre Ajustes, Controles de datos, Importar
          chats, y elige <code>openwebui-import.json</code>. Si la exportación pasó de 20 MB, importa cada
          trozo: <code>openwebui-import-01.json</code>, <code>-02.json</code> y los siguientes.
        </p>
        <p>
          <strong>Cada Project en su carpeta.</strong> La importación de OpenWebUI no crea carpetas. No
          importes el JSON general. Crea una carpeta por Project, descomprime el ZIP y arrastra el archivo de{" "}
          <code>por-project/</code> encima de esa carpeta. Los chats sueltos están en{" "}
          <code>sin-project.json</code>: impórtalo con Importar chats, porque ese archivo no va a ninguna
          carpeta. Los chats que en Cursor estaban archivados aparecen sin archivar cuando los arrastras a
          una carpeta.
        </p>
        <p>
          <strong>Un solo chat.</strong> Cada archivo de <code>chats/</code> se puede importar igual, con
          Importar chats.
        </p>
        <p>
          Si vuelves a exportar chats que ya habías importado, por ejemplo después de un cambio en la
          conversión, borra antes en OpenWebUI los chats antiguos y luego importa los nuevos.
        </p>
      </>
    ),
  },
  {
    title: "Qué verás al abrir un chat importado",
    body: (
      <>
        <p>
          El chat importado lleva el texto de la conversación. Los mensajes seguidos del agente se unen en
          una sola respuesta. El modelo aparece como <code>Cursor Cloud Agent</code>, porque Cursor no dice
          cuál se usó.
        </p>
        <p>
          En un Project, Cursor guarda como mensajes tuyos los avisos automáticos, por ejemplo cuando un
          agente termina y se lo cuenta al coordinador. En OpenWebUI esos avisos salen plegados al principio
          de la respuesta del agente, con el título «Aviso automático de Cursor». Ábrelos para leer el
          contenido. Si pegas uno de esos avisos dentro de un mensaje tuyo, ese mensaje sigue siendo tuyo.
        </p>
        <p>
          Las fechas son las de Cursor cuando se puede saber a qué turno corresponde cada mensaje. Si no,
          los mensajes conservan el orden con fechas aproximadas.
        </p>
        <p>
          Las imágenes, los vídeos y el resto de archivos no se ven dentro del chat importado. La
          conversación que entrega Cursor es solo texto. Si marcaste la descarga de artefactos, esos
          archivos están en el ZIP, en <code>artefactos/</code>, agrupados por el id del chat. Cursor solo
          entrega lo que el agente guardó en su carpeta de artefactos, hasta 100 archivos por chat. Las
          imágenes que adjuntaste tú en el chat no las devuelve la API.
        </p>
        <p>
          La dirección del chat en Cursor, los repositorios, las ramas y el uso de tokens quedan en los
          datos del chat importado. Las etiquetas son <code>cursor</code>, el nombre del Project y, si faltó
          la conversación, <code>cursor_incompleto</code>.
        </p>
      </>
    ),
  },
  {
    title: "Chats archivados, cortes y datos que faltan",
    body: (
      <>
        <p>
          La lista incluye los chats archivados. Si Cursor se niega a entregar la conversación de uno
          mientras está archivado, la app lo indica al terminar. <strong>Desarchivar, leer y volver a
          archivar</strong> es lo único que cambia algo en tu cuenta de Cursor, y solo ocurre si pulsas ese
          botón. Si detienes la exportación, los chats que se habían desarchivado se vuelven a archivar. Si
          alguno queda sin archivar, la app te dice cuáles.
        </p>
        <p>
          Un chat <strong>incompleto</strong> es uno del que Cursor no devolvió la conversación. En ese caso
          se guarda la respuesta final de cada turno. Si falta otro dato, como el uso de tokens o la lista
          de artefactos, la conversación sí está y el detalle queda en <code>manifest.json</code>.
        </p>
        <p>
          Si un chat seguía trabajando al exportarlo, lo que ocurra después no entra en el archivo.
        </p>
      </>
    ),
  },
  {
    title: "Clave, chats de ejemplo y qué no se exporta",
    body: (
      <>
        <p>
          La app usa la clave de usuario configurada en el servidor. Esa clave no se pide en esta página y
          no sale hacia el navegador. Tiene que ser una clave de usuario de Cursor: las de equipo o de
          servicio no sirven para leer tus chats. Solo la persona dueña de la clave puede usar la app
          publicada.
        </p>
        <p>
          Si el servidor no tiene clave, verás un aviso de chats de ejemplo. Esos chats son inventados y
          sirven para probar la exportación y la importación.
        </p>
        <p>
          No se exportan los chats locales del IDE, las sesiones del CLI ni los agentes que ya se borraron
          en Cursor. Un Project incluye como máximo los 1.000 agentes más recientes de su coordinador.
        </p>
      </>
    ),
  },
];

export function UsageGuide() {
  return (
    <section className="rounded-xl border bg-card text-card-foreground">
      <div className="flex flex-col gap-1 px-6 py-5">
        <h2 className="text-base font-semibold">Cómo usar la app</h2>
        <p className="text-sm text-muted-foreground">
          Opciones, pasos habituales e importación en OpenWebUI. Abre solo el apartado que necesites.
        </p>
      </div>
      <div className="divide-y border-t">
        {sections.map((section) => (
          <details key={section.title} className="group px-6 py-3">
            <summary className="cursor-pointer text-sm font-medium">{section.title}</summary>
            <div className="mt-3 flex flex-col gap-3 text-sm text-muted-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-foreground [&_strong]:font-medium [&_strong]:text-foreground">
              {section.body}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
