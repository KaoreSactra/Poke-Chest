import { useEffect, useRef, useState, type FormEvent } from "react";
import { disconnectSwitch, findSwitch, listSaves, pairSwitch, readSwitch, type SwitchFound } from "./api";

type Props = {
  /** Relê a lista de lugares depois de conectar ou desconectar. */
  refresh: () => Promise<void>;
  /** O primeiro lugar do Switch, para já aparecer aberto. */
  onConnected: (place: string) => void;
  /** Muda a cada releitura: o Switch pode ter fechado a tela dele. */
  revision: number;
};

/** Liga o app ao PokeChest do Switch: o save aberto nele e os bancos viram lugares nas Boxes. */
export function SwitchConnect({ refresh, onConnected, revision }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [connected, setConnected] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    readSwitch().then((status) => setConnected(status.connected), () => setConnected(false));
  }, [revision]);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  async function disconnect() {
    await disconnectSwitch();
    setConnected(false);
    await refresh();
  }

  if (connected) {
    return <button className="switch-ligado" onClick={disconnect} title="Encerrar a conexão com o Switch">Switch conectado: desconectar</button>;
  }

  return (
    <>
      <button className="switch-ligar" onClick={() => setOpen(true)}>Conectar Switch</button>
      {open && (
        <PairDialog
          ref={dialog}
          onClose={() => setOpen(false)}
          onPaired={async () => {
            setOpen(false);
            setConnected(true);
            await refresh();
            const place = (await listSaves()).find((item) => item.id.startsWith("switch-"));
            if (place) onConnected(place.id);
          }}
        />
      )}
    </>
  );
}

function PairDialog({ ref, onClose, onPaired }: { ref: React.Ref<HTMLDialogElement>; onClose: () => void; onPaired: () => Promise<void> }) {
  const [found, setFound] = useState<SwitchFound[] | null>(null);
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function search() {
    setFound(null);
    try {
      const list = await findSwitch();
      setFound(list);
      if (list.length) setAddress((typed) => typed || list[0].address);
    } catch {
      setFound([]);
    }
  }

  useEffect(() => {
    search();
  }, []);

  async function pair(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await pairSwitch(address, code);
      await onPaired();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="escolher ligar-switch" aria-labelledby="switch-title" onClose={onClose}>
      <header>
        <h2 id="switch-title">Conectar Switch</h2>
        <button className="discreto" onClick={onClose}>Fechar</button>
      </header>
      <p className="note">No PokeChest do Switch, abra o menu + e escolha “Conectar ao PC”. Os dois precisam estar na mesma rede.</p>
      <form onSubmit={pair}>
        <div className="achados" aria-live="polite">
          {found === null && <p className="note">Procurando na rede…</p>}
          {found?.map((item) => (
            <button type="button" key={item.address} aria-pressed={address === item.address} onClick={() => setAddress(item.address)}>
              <strong>{item.name}</strong>
              <small>{item.address}</small>
            </button>
          ))}
          {found?.length === 0 && (
            <p className="note">
              Nenhum Switch respondeu. Digite o endereço que aparece na tela dele ou{" "}
              <button type="button" className="discreto" onClick={search}>procure de novo</button>
            </p>
          )}
        </div>
        <label>
          Endereço
          <input value={address} onChange={(event) => setAddress(event.target.value)} placeholder="192.168.0.10:8121" spellCheck={false} />
        </label>
        <label>
          Código da tela do Switch
          <input
            className="codigo"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="off"
            placeholder="000000"
          />
        </label>
        {error && <p className="aviso erro" role="alert">{error}</p>}
        <button className="botao" disabled={busy || code.length !== 6 || !address.trim()}>{busy ? "Conectando…" : "Conectar"}</button>
      </form>
    </dialog>
  );
}
