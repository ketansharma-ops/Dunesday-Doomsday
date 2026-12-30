import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap text-xs font-semibold uppercase tracking-wider font-mono-tech transition-colors border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1657D7]/40 disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none',
  {
    variants: {
      variant: {
        default: 'bg-[#1657D7] text-white border-[#1657D7] hover:bg-[#0F254A] hover:border-[#0F254A]',
        dark: 'bg-[#0F254A] text-white border-[#0F254A] hover:bg-[#1657D7] hover:border-[#1657D7]',
        outline: 'bg-[#FFFFFF] text-[#0F254A] border-[#ACBED2] hover:border-[#1657D7] hover:bg-[#DBECFE] hover:text-[#0F254A]',
        ghost: 'bg-transparent text-[#3E5775] border-transparent hover:bg-[#E2EAF5] hover:text-[#0F254A]',
        danger: 'bg-[#B42318] text-white border-[#912018] hover:bg-[#912018]',
        subtle: 'bg-[#E2EAF5] text-[#0F254A] border-[#CEDDF2] hover:border-[#1657D7]',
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
    <div className={cn('bg-[#FFFFFF] border border-[#CEDDF2] shadow-panel', className)}>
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
          ? 'bg-[#0F254A] text-white border-[#0F254A]'
          : 'bg-[#E2EAF5] text-[#0F254A] border-[#CEDDF2]'
      )}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {index && (
          <span
            className={cn(
              'font-mono-tech text-[10px] font-bold px-1.5 py-0.5 shrink-0',
              dark
                ? 'bg-[#1657D7] text-white'
                : 'bg-[#0F254A] text-[#E3EEFF]'
            )}
          >
            {index}
          </span>
        )}
        <div className="min-w-0">
          <h3 className={cn('text-xs font-bold uppercase tracking-wider truncate font-display', dark ? 'text-white' : 'text-[#0F254A]')}>
            {title}
          </h3>
          {subtitle && (
            <p className={cn('text-[10px] font-mono-tech truncate', dark ? 'text-[#B7D7FE]' : 'text-[#3E5775]')}>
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
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 mb-5 border-b border-[#ACBED2]">
      <div>
        <div className="flex items-center gap-2 mb-1.5">
          <span className="font-mono-tech text-[10px] font-bold bg-[#1657D7] text-white px-2 py-0.5">
            SEC {index}
          </span>
          <span className="font-mono-tech text-[10px] uppercase tracking-widest text-[#3E5775]">
            DOOMSDAY // SOC COMMAND
          </span>
        </div>
        <h1 className="text-2xl md:text-3xl font-bold uppercase tracking-tight text-[#0F254A] font-display leading-none">
          {title}
        </h1>
        <p className="text-xs text-[#3E5775] mt-1.5 max-w-2xl">{subtitle}</p>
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
    <div className="flex flex-col items-center justify-center text-center py-10 px-6 border border-dashed border-[#ACBED2] bg-[#E2EAF5]/60">
      <div className="font-mono-tech text-[10px] uppercase tracking-widest text-[#3E5775] mb-1">NO DATA RECORDED</div>
      <div className="font-display font-bold text-sm uppercase text-[#0F254A]">{title}</div>
      <p className="text-xs text-[#3E5775] mt-1 max-w-md">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'h-9 px-3 bg-[#FFFFFF] border border-[#ACBED2] text-xs text-[#0F254A] placeholder:text-[#5A7391] focus:outline-none focus:border-[#1657D7] focus:ring-1 focus:ring-[#1657D7]/25 font-mono-tech',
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
        'h-9 px-2.5 bg-[#FFFFFF] border border-[#ACBED2] text-xs text-[#0F254A] font-mono-tech focus:outline-none focus:border-[#1657D7] cursor-pointer',
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
}
