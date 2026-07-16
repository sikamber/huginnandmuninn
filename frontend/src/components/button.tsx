
const VARIANT_CLASSES = {
  default: "text-gray-300 hover:bg-gray-800",
  active: "bg-blue-600 text-white",
  passive: "text-gray-300 bg-gray-500",
  success: "bg-green-800 text-white",
  danger: "bg-red-800 text-white"
} as const

export type Variant = keyof typeof VARIANT_CLASSES


export function BaseButton({ onClick, variant = "default", label, alignment = "center", padding = "px-3 py-1", bold = false }: {
  onClick: () => void
  variant?: Variant
  label: string
  alignment?: string
  padding?: string
  bold?: boolean
}) {

  return (
    <button
      onClick={onClick}
      className={`w-full text-${alignment} ${padding} rounded-md text-sm ${VARIANT_CLASSES[variant]}${bold ? " font-bold" : ""}`}>
      {label}
    </button>
  )

}
export function SidebarButton({ onClick, isActive, label }: {
  onClick: () => void
  isActive: boolean
  label: string
}) {
  return <BaseButton onClick={onClick} variant={isActive ? "active" : "default"} label={label} padding="px-3 py-2" alignment="left" />;
}

export function SmallButton({ onClick, isActive, label }: {
  onClick: () => void
  isActive: boolean
  label: string
}) {
  return <BaseButton onClick={onClick} variant={isActive ? "active" : "default"} label={label} padding="px-1 py-1" alignment="center" />;
}
