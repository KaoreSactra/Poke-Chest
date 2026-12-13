import { useState, type FormEvent } from "react";
import { LinkForm } from "./LinkForm";
import {
  addLink, browseConsole, removeConsole, removeLink, resolveLink, saveConsole, syncLink, updateLink,
  type ConsoleInfo, type ConsoleLink, type LinkOptions, type LinkStatus, type RemoteEntry,
} from "./api";

type Props = {
  consoles: ConsoleInfo[];
  links: ConsoleLink[];
  status: LinkStatus[];
  saveName: (saveId: string | null) => string | undefined;
  reload: () => Promise<void>;
};

const EMPTY = { id: "", name: "", host: "", port: 5000, user: "", intervalMinutes: 10, password: "" };

export function ConsoleSettings({ consoles, links, status, saveName, reload }: Props) {
  const [form, setForm] = useState<typeof EMPTY | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState("");

  async function run(action: () => Promise<void>) {
    setError("");
    try {
      await action();
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    run(async () => {
      await saveConsole(form!);
      setForm(null);
    });
  }

  const field = (key: keyof typeof EMPTY, label: string, type = "text", hint = "") => (
    <label>
      {label}
      <input
        type={type}
        value={form![key]}
        placeholder={hint}
        required={key === "host"}
        onChange={(event) => setForm({ ...form!, [key]: type === "number" ? Number(event.target.value) : event.target.value })}
      />
    </label>
  );

  return (
    <>
      <p className="note">
        O app baixa o backup mais novo de cada jogo em segundo plano. Ao enviar, cria um .zip novo ao lado dos
        originais, para você restaurar pelo JKSV.
      </p>
      {error && <p role="alert">{error}</p>}

      {consoles.map((console) => (
        <section key={console.id} className="console">
          <header>
            <div>
              <strong>{console.name}</strong>
              <small>
                {console.host}:{console.port} · {console.intervalMinutes ? `a cada ${console.intervalMinutes} min` : "só ao abrir"}
              </small>
            </div>
            <button className="discreto" onClick={() => setForm({ ...console, password: "" })}>Editar</button>
            <button className="discreto" onClick={() => run(() => removeConsole(console.id))}>Remover</button>
          </header>

          <ul>
            {links
              .filter((link) => link.consoleId === console.id)
              .map((link) => {
                const current = status.find((item) => item.id === link.id);
                return (
                  <li key={link.id} className="vinculo">
                    <strong>{saveName(link.saveId) ?? link.folder}</strong>
                    <small>
                      {link.folder} · {link.pattern ? `filtro ${link.pattern}` : "o .zip mais novo"}
                      {link.sendBack && ` · envia como ${link.uploadName || "PokeChest - {data}_{hora}.zip"}`}
                    </small>
                    <p className={`situacao ${current?.kind ?? ""}`}>{current?.message ?? "Aguardando…"}</p>
                    {current?.kind === "conflito" && (
                      <div className="acoes">
                        <button className="botao" onClick={() => run(() => resolveLink(link.id, true))}>Usar o do console</button>
                        <button className="botao" onClick={() => run(() => resolveLink(link.id, false))}>Enviar o do app</button>
                      </div>
                    )}
                    <div className="acoes">
                      <button className="discreto" onClick={() => setEditing(editing === link.id ? "" : link.id)}>
                        Filtro e envio
                      </button>
                      <button className="discreto" onClick={() => run(() => syncLink(link.id))}>Sincronizar</button>
                      <button className="discreto" onClick={() => run(() => removeLink(link.id))}>Parar</button>
                    </div>
                    {editing === link.id && (
                      <LinkForm
                        consoleId={console.id}
                        folder={link.folder}
                        initial={link}
                        action="Salvar"
                        onCancel={() => setEditing("")}
                        onSubmit={(options) =>
                          run(async () => {
                            await updateLink(link.id, link.folder, options);
                            setEditing("");
                          })
                        }
                      />
                    )}
                  </li>
                );
              })}
          </ul>
          <FolderPicker console={console} onPick={(folder, options) => run(() => addLink(console.id, folder, options))} />
        </section>
      ))}

      {form ? (
        <form className="formulario" onSubmit={submit}>
          {field("name", "Nome", "text", "Meu Switch")}
          {field("host", "Endereço", "text", "192.168.0.10")}
          {field("port", "Porta", "number")}
          {field("user", "Usuário", "text", "em branco: anônimo")}
          {field("password", "Senha", "password", form.id ? "em branco: manter" : "")}
          {field("intervalMinutes", "Intervalo (min)", "number")}
          <p className="note">A senha fica em texto puro em consoles.json, na pasta de dados do app.</p>
          <div className="acoes">
            <button className="botao" type="submit">Salvar console</button>
            <button className="discreto" type="button" onClick={() => setForm(null)}>Cancelar</button>
          </div>
        </form>
      ) : (
        <div className="acoes">
          <button className="botao" onClick={() => setForm(EMPTY)}>Adicionar console</button>
        </div>
      )}
    </>
  );
}

/** Navega pelas pastas do console até a do jogo. Também serve para testar a conexão. */
function FolderPicker({ console, onPick }: { console: ConsoleInfo; onPick: (folder: string, options: LinkOptions) => void }) {
  const [folder, setFolder] = useState<string | null>(null);
  const [entries, setEntries] = useState<RemoteEntry[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState("");

  async function open(path: string) {
    setBusy(true);
    setMessage("");
    try {
      setEntries(await browseConsole(console.id, path));
      setFolder(path);
    } catch (cause) {
      // Sem a pasta do JKSV, começa pela raiz.
      if (path === "/JKSV" && folder === null) {
        await open("/");
        return;
      }
      setMessage(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  if (folder === null)
    return (
      <>
        <div className="acoes">
          <button className="botao" disabled={busy} onClick={() => open("/JKSV")}>
            {busy ? "Conectando…" : "Adicionar jogo do console"}
          </button>
        </div>
        {message && <p role="alert">{message}</p>}
      </>
    );

  const join = (name: string) => `${folder === "/" ? "" : folder}/${name}`;
  const close = () => {
    setChosen("");
    setFolder(null);
  };

  if (chosen)
    return (
      <div className="pastas">
        <strong>{chosen}</strong>
        <LinkForm
          consoleId={console.id}
          folder={chosen}
          initial={{ sendBack: true, pattern: "", uploadName: "" }}
          action="Acompanhar esta pasta"
          onCancel={close}
          onSubmit={(options) => {
            onPick(chosen, options);
            close();
          }}
        />
      </div>
    );

  return (
    <div className="pastas">
      <strong>{folder}</strong>
      {message && <p role="alert">{message}</p>}
      <ul>
        {folder !== "/" && (
          <li>
            <button disabled={busy} onClick={() => open(folder.slice(0, folder.lastIndexOf("/")) || "/")}>‹ Voltar</button>
          </li>
        )}
        {entries
          .filter((entry) => entry.folder)
          .map((entry) => (
            <li key={entry.name}>
              <button disabled={busy} onClick={() => open(join(entry.name))}>{entry.name}</button>
            </li>
          ))}
      </ul>
      <div className="acoes">
        <button className="botao" disabled={busy || folder === "/"} onClick={() => setChosen(folder)}>
          Usar esta pasta
        </button>
        <button className="discreto" onClick={close}>Cancelar</button>
      </div>
    </div>
  );
}
