import { litDots } from "./digits";

/** A number drawn with dots. Only lit dots are drawn; the number is the accessible name. */
export function DotDigits({ value }: { value: number }) {
  const text = String(value);
  return (
    <span className="digits" role="img" aria-label={text}>
      {[...text].map((digit, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: digits have no identity, only a place
        <svg key={at} viewBox="0 0 50 70" aria-hidden="true">
          {litDots(digit).map(({ col, row }) => (
            <circle
              key={`${col}-${row}`}
              className="on"
              cx={5 + col * 10}
              cy={5 + row * 10}
              r="3.8"
            />
          ))}
        </svg>
      ))}
    </span>
  );
}
