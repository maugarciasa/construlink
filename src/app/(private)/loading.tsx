export default function PrivateLoading() {
  return (
    <div aria-busy="true" aria-live="polite" role="status">
      <span className="sr-only">Carregando…</span>
      <span aria-hidden="true" className="skeleton" style={{ height: "2rem", width: "40%", marginBottom: "1rem" }} />
      <span aria-hidden="true" className="skeleton" style={{ height: "8rem", marginBottom: "1rem" }} />
      <span aria-hidden="true" className="skeleton" style={{ height: "12rem" }} />
    </div>
  );
}
