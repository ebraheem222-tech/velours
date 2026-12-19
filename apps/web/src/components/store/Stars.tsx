/** A rating out of five as stars, read out as one sentence. */
export function Stars({ rating, label }: { rating: number; label: string }) {
  return (
    <span className="stars" role="img" aria-label={label}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} aria-hidden="true" className={i <= Math.round(rating) ? "star star-on" : "star"}>
          ★
        </span>
      ))}
    </span>
  );
}
