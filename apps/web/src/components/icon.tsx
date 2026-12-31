const PATHS = {
  check: "M4.5 10.5l3.5 3.5 7.5-8",
  chevronDown: "M6 8l4 4 4-4",
  chevronRight: "M8 6l4 4-4 4",
  chevronUp: "M6 12l4-4 4 4",
  close: "M5.5 5.5l9 9M14.5 5.5l-9 9",
  collapse: "M6 4l4 4 4-4M6 16l4-4 4 4",
  copy: "M7.5 7.5h8v8h-8zM12.5 7.5v-3h-8v8h3",
  download: "M10 3.5v8.5M6.5 9l3.5 3.5L13.5 9M4 16h12",
  error: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM10 6.5v4M10 13.4v.1",
  keyboard: "M3 5.5h14v9h-14zM6 8.5v.1M9 8.5v.1M12 8.5v.1M14.5 8.5v.1M7 11.8h6",
  find: "M9 14.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM13 13l3.5 3.5",
  pin: "M7 3.5h6M8 3.5v5l-2.5 3.5h9L12 8.5v-5M10 12v4.5",
  terminal: "M3 4.5h14v11h-14zM6 8l2.5 2L6 12M10.5 12.5h3.5",
  upload: "M10 12V3.5M6.5 7L10 3.5 13.5 7M4 16h12",
  expand: "M6 8l4-4 4 4M6 12l4 4 4-4",
};

export type IconName = keyof typeof PATHS;

interface IconProps {
  name: IconName;
  size?: number;
}

export function Icon({ name, size = 16 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
