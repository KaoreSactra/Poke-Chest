import { useState, type FormEvent } from "react";
import { previewFolder, type LinkOptions, type RemoteFile } from "./api";

const DEFAULT_NAME = "PokeChest - {data}_{hora}.zip";

type Props = {
  consoleId: string;
  folder: string;
  initial: LinkOptions;
  action: string;
  onSubmit: (options: LinkOptions) => void;
  onCancel: () => void;
};

/** Qual arquivo puxar e com que nome devolver, com a prévia do que o filtro aceita. */
export function LinkForm({ consoleId, folder, initial, action, onSubmit, onCancel }: Props) {
  const [options, setOptions] = useState<LinkOptions>({
    sendBack: initial.sendBack,
    pattern: initial.pattern,
    uploadName: initial.uploadName,
  });
  const [files, setFiles] = useState<RemoteFile[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function preview() {
    setBusy(true);
    setError("");
    try {
      setFiles(await previewFolder(consoleId, folder, options.pattern));
    } catch (cause) {
      setFiles(null);
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit(options);
  }

  return (
    <form className="formulario um" onSubmit={submit}>
      <label>
        Quais arquivos puxar
        <input
          value={options.pattern}
          placeholder="vazio: o save mais novo (.zip, main, .sav…) · *.sav · /^Gus.*\\.zip$/"
          onChange={(event) => {
            setOptions({ ...options, pattern: event.target.value });
            setFiles(null);
          }}
        />
      </label>
      <p className="note">
        Use * e ?, ou uma expressão regular entre barras. De todos os que passam, só <strong>o mais novo</strong> é
        baixado.
      </p>
      <div className="acoes">
        <button type="button" className="discreto" disabled={busy} onClick={preview}>
          {busy ? "Consultando…" : "Ver o que será baixado"}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {files && (
        <ul className="previa">
          {files.length === 0 && <li>Nenhum arquivo passa neste filtro.</li>}
          {files.slice(0, 6).map((file, index) => (
            <li key={file.name} className={index === 0 ? "escolhido" : undefined}>
              <span>{file.name}</span>
              <small>{index === 0 ? "será baixado" : "ignorado (mais antigo)"}</small>
            </li>
          ))}
          {files.length > 6 && <li>e mais {files.length - 6}, mais antigos</li>}
        </ul>
      )}

      <label className="marcar">
        <input
          type="checkbox"
          checked={options.sendBack}
          onChange={(event) => setOptions({ ...options, sendBack: event.target.checked })}
        />
        Enviar de volta ao console depois de mover
      </label>
      {options.sendBack && (
        <>
          <label>
            Nome do arquivo enviado
            <input
              value={options.uploadName}
              placeholder={DEFAULT_NAME}
              onChange={(event) => setOptions({ ...options, uploadName: event.target.value })}
            />
          </label>
          <p className="note">
            {"{data}"} e {"{hora}"} viram a data e a hora do envio. Um nome fixo substitui o arquivo de mesmo nome no
            console.
          </p>
        </>
      )}

      <div className="acoes">
        <button className="botao" type="submit">{action}</button>
        <button className="discreto" type="button" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}
