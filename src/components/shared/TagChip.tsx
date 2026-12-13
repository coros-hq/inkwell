import { useAppStore } from '../../store/useAppStore'

interface TagChipProps {
  tag: string
}

/** Defined tags get a soft tint of their colour; board labels etc. keep the theme chip. */
export function TagChip({ tag }: TagChipProps) {
  const color = useAppStore((s) => s.tagDefs.find((d) => d.name === tag)?.color)
  return (
    <span
      className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium ${color ? '' : 'bg-tag-bg text-tag-text'}`}
      style={color ? {
        background: `color-mix(in srgb, ${color} 16%, transparent)`,
        color: `color-mix(in srgb, ${color} 65%, hsl(var(--foreground)))`,
      } : undefined}
    >
      {tag}
    </span>
  )
}
