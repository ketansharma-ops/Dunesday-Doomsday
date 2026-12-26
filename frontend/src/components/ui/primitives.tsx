import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap text-xs font-semibold uppercase tracking-wider font-mono-tech transition-colors border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171716]/40 disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none',
  {
    variants: {
      variant: {
        default: 'bg-[#F2DC00] text-[#171716] border-[#C9B600] hover:bg-[#171716] hover:text-[#F2DC00] hover:border-[#171716]',
        dark: 'bg-[#171716] text-white border-[#171716] hover:bg-[#2E2E2B]',
        outline: 'bg-[#FFFFFF] text-[#171716] border-[#C4C3BC] hover:border-[#171716] hover:bg-[#F8F7F4]',
        ghost: 'bg-transparent text-[#171716] border-transparent hover:bg-[#E7E6DF]',
        danger: 'bg-[#A62626] text-white border-[#8E1F1F] hover:bg-[#8E1F1F]',
        subtle: 'bg-[#F8F7F4] text-[#171716] border-[#D7D6CF] hover:border-[#171716]',
      },
      size: {
        sm: 'h-7 px-2.5 text-[11px]',
        default: 'h-9 px-3.5 text-xs',
        lg: 'h-10 px-5 text-xs',
        icon: 'h-8 w-8 p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button'
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
  }
)
Button.displayName = 'Button'

export function Panel({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn('bg-[#FFFFFF] border border-[#D7D6CF] shadow-panel', className)}>
      {children}
    </div>
  )
}

export function PanelHeader({
  index,
  title,
  subtitle,
  right,
  dark = false,
}: {
  index?: string
  title: string
  subtitle?: string
  right?: React.ReactNode
  dark?: boolean
}) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 px-4 py-2.5 border-b',
        dark
          ? 'bg-[#171716] text-white border-[#171716]'
          : 'bg-[#F8F7F4] text-[#171716] border-[#D7D6CF]'
      )}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {index && (
          <span
            className={cn(
              'font-mono-tech text-[10px] font-bold px-1.5 py-0.5 border shrink-0',
              dark
                ? 'bg-[#232321] text-[#F2DC00] border-[#F2DC00]/70'
                : 'bg-[#171716] text-[#F2DC00] border-[#171716]'
            )}
          >
            {index}
          </span>
        )}
        <div className="min-w-0">
          <h3 className="text-xs font-bold uppercase tracking-wider truncate font-display">{title}</h3>
          {subtitle && (
            <p className={cn('text-[10px] font-mono-tech truncate', dark ? 'text-[#C8C7C0]' : 'text-[#6A6A63]')}>
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {right && <div className="flex items-center gap-2 shrink-0">{right}</div>}
    </div>
  )
}

export function SectionHeader({
  index,
  title,
  subtitle,
  actions,
}: {
  index: string
  title: string
  subtitle: string
  actions?: React.ReactNode
}) {
  return (
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 mb-5 border-b border-[#C4C3BC]">
      <div>
        <div className="flex items-center gap-2 mb-1.5">
          <span className="font-mono-tech text-[10px] font-bold bg-[#171716] text-[#F2DC00] px-2 py-0.5">
            SEC {index}
          </span>
          <span className="font-mono-tech text-[10px] uppercase tracking-widest text-[#787770]">
            DOOMSDAY // SOC COMMAND
          </span>
        </div>
        <h1 className="text-2xl md:text-3xl font-bold uppercase tracking-tight text-[#171716] font-display leading-none">
          {title}
        </h1>
        <p className="text-xs text-[#5B5B56] mt-1.5 max-w-2xl">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Badge({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono-tech font-semibold uppercase tracking-wider border whitespace-nowrap',
        className
      )}
    >
      {children}
    </span>
  )
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-6 border border-dashed border-[#C4C3BC] bg-[#F8F7F4]">
      <div className="font-mono-tech text-[10px] uppercase tracking-widest text-[#787770] mb-1">NO DATA RECORDED</div>
      <div className="font-display font-bold text-sm uppercase text-[#171716]">{title}</div>
      <p className="text-xs text-[#5B5B56] mt-1 max-w-md">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'h-9 px-3 bg-[#FFFFFF] border border-[#C4C3BC] text-xs text-[#171716] placeholder:text-[#787770] focus:outline-none focus:border-[#171716] focus:ring-1 focus:ring-[#171716]/20 font-mono-tech',
        className
      )}
      {...props}
    />
  )
)
Input.displayName = 'Input'

export function SelectNative({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'h-9 px-2.5 bg-[#FFFFFF] border border-[#C4C3BC] text-xs text-[#171716] font-mono-tech focus:outline-none focus:border-[#171716] cursor-pointer',
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
}
