function SummaryCard({ label, value, hint, icon }) {
  return (
    <article className="summary-card">
      <div className="summary-card-header">
        <span className="summary-card-label">{label}</span>
        <span className="summary-card-icon" aria-hidden="true">{icon}</span>
      </div>
      <div className="summary-card-value">{value}</div>
      <div className="summary-card-hint">{hint}</div>
    </article>
  );
}

export default SummaryCard;
