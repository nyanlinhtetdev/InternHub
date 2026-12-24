type Props = { className?: string };

export default function BrandMark({ className = "h-9 w-14" }: Props) {
  return <img src="/internhub-mark.svg" alt="" aria-hidden="true" className={"shrink-0 object-contain " + className} />;
}
