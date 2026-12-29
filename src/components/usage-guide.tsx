const sections = [
  {
    title: "What each option does",
    body: (
      <>
        <p>
          <strong>Load chats</strong> asks Cursor for the agents and Projects on the account that owns the
          key. <strong>Reload</strong> refreshes that list. Search filters by name, id, or Project.{" "}
          <strong>Select</strong> and <strong>Clear</strong> apply to what is visible: every chat, or only
          the search results.
        </p>
        <p>
          <strong>Save tools and reasoning</strong> is on by default. It stores tool calls and reasoning from
          recent chats. Cursor deletes that data after a short time, so older chats have nothing to save. It
          goes in <code>cursor-original/</code> and does not appear in OpenWebUI.
        </p>
        <p>
          <strong>Also download artifacts</strong> is off by default. When it is on, the ZIP includes the
          screenshots, videos, and other files the agent saved in its artifacts folder, under{" "}
          <code>artifacts/</code>. The ZIP can get large. Those files are not part of the chat you import
          into OpenWebUI.
        </p>
        <p>
          <strong>Export</strong> reads the selected chats. <strong>Stop</strong> ends the export. You can
          then <strong>Continue</strong> with what is left, or <strong>Retry</strong> the chats that failed.{" "}
          <strong>Start over</strong> discards the result and exports the current selection again.
        </p>
        <p>
          <strong>Download everything (ZIP)</strong> includes the chats, the original Cursor data, and the
          artifacts if you asked for them. <strong>Import JSON only</strong> downloads just the files
          OpenWebUI can import.
        </p>
      </>
    ),
  },
  {
    title: "Usual steps",
    body: (
      <ol className="list-decimal space-y-2 pl-5">
        <li>
          Click <strong>Load chats</strong> and wait for the list to finish.
        </li>
        <li>
          Select the chats you want. For a Project, select the coordinator and that Project&apos;s agents if
          you want those too.
        </li>
        <li>Leave the options as they are, unless you want the artifact files in the ZIP.</li>
        <li>
          Click <strong>Export</strong> and keep this tab open until it finishes. If you close or reload
          the page, you have to start again.
        </li>
        <li>If Cursor asks the app to wait, the app shows the time and continues on its own.</li>
        <li>Download the ZIP or just the JSON, and import it into OpenWebUI as described below.</li>
      </ol>
    ),
  },
  {
    title: "Import into OpenWebUI",
    body: (
      <>
        <p>
          OpenWebUI adds imported chats next to the ones you already have. Importing the same file again
          duplicates those chats. Use only one of these methods.
        </p>
        <p>
          <strong>All chats together.</strong> In OpenWebUI open Settings, Data Controls, Import Chats, and
          choose <code>openwebui-import.json</code>. If the export was larger than 20 MB, import each part:{" "}
          <code>openwebui-import-01.json</code>, <code>-02.json</code>, and so on.
        </p>
        <p>
          <strong>Each Project in its own folder.</strong> OpenWebUI import does not create folders. Do not
          import the combined JSON. Create one folder per Project, unzip the download, and drop that
          Project&apos;s file from <code>by-project/</code> onto the folder. Loose chats are in{" "}
          <code>no-project.json</code>: import that file with Import Chats, because it does not belong in a
          folder. Chats that were archived in Cursor show up unarchived when you drop them onto a folder.
        </p>
        <p>
          <strong>A single chat.</strong> Each file in <code>chats/</code> can be imported the same way,
          with Import Chats.
        </p>
        <p>
          If you export chats you already imported, for example after a change in the conversion, delete the
          old chats in OpenWebUI first and then import the new ones.
        </p>
      </>
    ),
  },
  {
    title: "What an imported chat looks like",
    body: (
      <>
        <p>
          The imported chat contains the conversation text. Consecutive agent messages are joined into one
          reply. The model is shown as <code>Cursor Cloud Agent</code>, because Cursor does not say which
          model was used.
        </p>
        <p>
          In a Project, Cursor stores automatic notices as your messages, for example when an agent finishes
          and reports to the coordinator. In OpenWebUI those notices appear collapsed at the start of the
          agent reply, titled “Cursor automatic notice”. Open one to read it. If you paste one of those
          notices inside a message of your own, that message stays yours.
        </p>
        <p>
          Dates come from Cursor when the app can tell which turn a message belongs to. Otherwise the
          messages keep their order with approximate dates.
        </p>
        <p>
          Images, videos, and other files do not appear inside the imported chat. The conversation Cursor
          returns is text only. If you turned on artifact download, those files are in the ZIP under{" "}
          <code>artifacts/</code>, grouped by chat id. Cursor only returns files the agent saved in its
          artifacts folder, up to 100 files per chat. Images you attached yourself are not returned by the
          API.
        </p>
        <p>
          The Cursor chat URL, repositories, branches, and token usage are stored with the imported chat.
          The tags are <code>cursor</code>, the Project name, and <code>cursor_incomplete</code> when the
          conversation is missing.
        </p>
      </>
    ),
  },
  {
    title: "Archived chats, stops, and missing data",
    body: (
      <>
        <p>
          The list includes archived chats. If Cursor refuses to return a conversation while the chat is
          archived, the app says so when the export finishes.{" "}
          <strong>Unarchive, read, and archive again</strong> is the only action that changes your Cursor
          account, and it happens only if you click that button. If you stop the export, chats that were
          unarchived are archived again. If any stay unarchived, the app names them.
        </p>
        <p>
          An <strong>incomplete</strong> chat is one whose conversation Cursor did not return. In that case
          the export keeps the final reply of each turn. If some other detail is missing, such as token
          usage or the artifact list, the conversation is still there and the detail is in{" "}
          <code>manifest.json</code>.
        </p>
        <p>If a chat was still working when you exported it, anything after that is not in the file.</p>
      </>
    ),
  },
  {
    title: "API key, sample chats, and what is not exported",
    body: (
      <>
        <p>
          The app uses the user API key configured on the server. This page does not ask for the key, and
          the key is not sent to the browser. It must be a Cursor user key: team and service keys cannot
          read your chats. Only the person who owns the key can use the published app.
        </p>
        <p>
          If the server has no key, you will see a sample-chats notice. Those chats are invented, and they
          are enough to try the export and the import.
        </p>
        <p>
          Local IDE chats, CLI sessions, and agents already deleted in Cursor are not exported. A Project
          includes at most the 1,000 most recent agents of its coordinator.
        </p>
      </>
    ),
  },
];

export function UsageGuide() {
  return (
    <section className="rounded-xl border bg-card text-card-foreground">
      <div className="flex flex-col gap-1 px-6 py-5">
        <h2 className="text-base font-semibold">How to use this app</h2>
        <p className="text-sm text-muted-foreground">
          Options, usual steps, and importing into OpenWebUI. Open only the section you need.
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
