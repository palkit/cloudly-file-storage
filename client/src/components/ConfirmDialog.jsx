import { useCallback, useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";

export function useConfirmDialog() {
  const [request, setRequest] = useState(null);
  const pending = useRef(null);

  const confirm = useCallback((details) => new Promise((resolve) => {
    pending.current?.(false);
    pending.current = resolve;
    setRequest(details);
  }), []);

  const finish = useCallback((accepted) => {
    const resolve = pending.current;
    pending.current = null;
    setRequest(null);
    resolve?.(accepted);
  }, []);

  useEffect(() => () => { pending.current?.(false); pending.current = null; }, []);

  return { confirm, confirmation: request ? <ConfirmDialog details={request} onFinish={finish} /> : null };
}

function ConfirmDialog({ details, onFinish }) {
  const dialog = useRef(null);
  const cancel = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    cancel.current?.focus();
    return () => element.close();
  }, []);

  return <dialog ref={dialog} className="cloudly-confirm-dialog" aria-labelledby="confirm-title" aria-describedby="confirm-description"
    onCancel={(event) => { event.preventDefault(); onFinish(false); }}
    onClick={(event) => { if (event.target === event.currentTarget) onFinish(false); }}>
    <div className="cloudly-confirm-content">
      <span className="cloudly-confirm-icon"><Trash2 size={21} /></span>
      <h2 id="confirm-title">{details.title}</h2>
      <p id="confirm-description">{details.description}</p>
      {details.name && <div className="cloudly-confirm-name">{details.name}</div>}
      <div className="cloudly-confirm-actions">
        <button ref={cancel} type="button" className="cloudly-confirm-cancel" onClick={() => onFinish(false)}>Cancel</button>
        <button type="button" className="cloudly-confirm-submit" onClick={() => onFinish(true)}>{details.action}</button>
      </div>
    </div>
  </dialog>;
}
