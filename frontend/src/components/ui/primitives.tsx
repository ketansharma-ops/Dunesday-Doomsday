import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap text-xs font-semibold uppercase tracking-wider font-mono-tech transition-colors border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171717] disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none',
  {
    variants: {
      variant: {
        default: 'bg-[#FFF700] text-[#171717] border-[#171717] hover:bg-[#171717] hover:text-[#FFF700]',
        dark: 'bg-[#171717] text-white border-[#171717] hover:bg-[#FFF700] hover:text-[#171717]',
        outline: 'bg-[#FFFFFF] text-[#171717] border-[#171717] hover:bg-[#F6F5F2]',
        ghost: 'bg-transparent text-[#171717] border-transparent hover:bg-[#DDDDDA]/60',
        danger: 'bg-[#B91C1C] text-white border-[#171717] hover:bg-[#991B1B]',
        subtle: 'bg-[#F6F5F2] text-[#171717] border-[#DDDDDA] hover:border-[#171717]',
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
    <div className={cn('bg-[#FFFFFF] border border-[#171717]', className)}>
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
        dark ? 'bg-[#171717] text-white border-[#171717]' : 'bg-[#F6F5F2] text-[#171717] border-[#171717]'
      )}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {index && (
          <span
            className={cn(
              'font-mono-tech text-[10px] font-bold px-1.5 py-0.5 border shrink-0',
              dark
                ? 'bg-[#FFF700] text-[#171717] border-[#FFF700]'
                : 'bg-[#171717] text-[#FFF700] border-[#171717]'
            )}
          >
            {index}
          </span>
        )}
        <div className="min-w-0">
          <h3 className="text-xs font-bold uppercase tracking-wider truncate font-display">{title}</h3>
          {subtitle && (
            <p className={cn('text-[10px] font-mono-tech truncate', dark ? 'text-[#DDDDDA]' : 'text-[#51514F]')}>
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
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 mb-5 border-b-2 border-[#171717]">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <span className="font-mono-tech text-[11px] font-bold bg-[#FFF700] text-[#171717] px-2 py-0.5 border border-[#171717]">
            SEC {index}
          </span>
          <span className="font-mono-tech text-[11px] uppercase tracking-widest text-[#51514F]">
            DOOMSDAY // SOC COMMAND
          </span>
        </div>
        <h1 className="text-2xl md:text-3xl font-bold uppercase tracking-tight text-[#171717] font-display leading-none">
          {title}
        </h1>
        <p className="text-xs text-[#51514F] mt-1.5 max-w-2xl">{subtitle}</p>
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
    <div className="flex flex-col items-center justify-center text-center py-10 px-6 border border-dashed border-[#51514F] bg-[#F6F5F2]">
      <div className="font-mono-tech text-[10px] uppercase tracking-widest text-[#51514F] mb-1">NO DATA RECORDED</div>
      <div className="font-display font-bold text-sm uppercase text-[#171717]">{title}</div>
      <p className="text-xs text-[#51514F] mt-1 max-w-md">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'h-9 px-3 bg-[#FFFFFF] border border-[#171717] text-xs text-[#171717] placeholder:text-[#51514F] focus:outline-none focus:bg-[#FFF700]/15 font-mono-tech',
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
        'h-9 px-2.5 bg-[#FFFFFF] border border-[#171717] text-xs text-[#171717] font-mono-tech focus:outline-none cursor-pointer',
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
}
