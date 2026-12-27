interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 28, className = '' }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" fill="#10a37f" />
      <path
        d="M9.5 16C9.5 12.4101 12.4101 9.5 16 9.5C18.3087 9.5 20.3363 10.7036 21.4882 12.5175"
        stroke="white"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M22.5 16C22.5 19.5899 19.5899 22.5 16 22.5C13.6913 22.5 11.6637 21.2964 10.5118 19.4825"
        stroke="white"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="16" cy="16" r="2.2" fill="white" />
    </svg>
  );
}
