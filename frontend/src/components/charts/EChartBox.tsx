import { useEffect, useRef } from 'react'
import * as echarts from 'echarts'

interface EChartBoxProps {
  option: echarts.EChartsOption
  height?: number | string
  className?: string
}

/**
 * Lightweight Apache ECharts wrapper using canvas rendering for high-frequency SOC charts.
 */
export function EChartBox({ option, height = 240, className = '' }: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)

  useEffect(() => {
    if (!containerRef.current) return
    const instance = echarts.init(containerRef.current, undefined, { renderer: 'canvas' })
    chartRef.current = instance

    const ro = new ResizeObserver(() => {
      instance.resize()
    })
    ro.observe(containerRef.current)

    return () => {
      ro.disconnect()
      instance.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    if (chartRef.current) {
      chartRef.current.setOption(option, { notMerge: true, lazyUpdate: true })
    }
  }, [option])

  return <div ref={containerRef} style={{ height, width: '100%' }} className={className} />
}
