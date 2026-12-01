import { useEffect, useState } from 'react'
import { Alert, Button, Modal, Space, Spin } from 'antd'
import { ExpandOutlined, ReloadOutlined } from '@ant-design/icons'
import { eastmoneyIntradayUrl } from '../utils/eastmoneyIntraday'

interface Props {
  tsCode: string
  height: number
}

interface FrameProps {
  url: string
  tsCode: string
  height: number | string
}

const IntradayFrame = ({ url, tsCode, height }: FrameProps) => {
  const [status, setStatus] = useState<'loading' | 'opened' | 'slow' | 'error'>('loading')

  useEffect(() => {
    if (status !== 'loading') return
    const timer = window.setTimeout(() => setStatus('slow'), 15000)
    return () => window.clearTimeout(timer)
  }, [status])

  return (
    <div>
      {status === 'loading' && (
        <Space size={8} role="status" style={{ marginBottom: 8, color: 'var(--text-muted)' }}>
          <Spin size="small" /> 正在打开东方财富分时页面...
        </Space>
      )}
      {(status === 'slow' || status === 'error') && (
        <Alert
          type="warning"
          showIcon
          title={status === 'error' ? '分时页面未能打开' : '分时页面打开较慢'}
          description="可重新加载或使用弹窗查看；若仍为空白，请稍后重试。"
          style={{ marginBottom: 8 }}
        />
      )}
      <div style={{ height, overflowX: 'auto', borderRadius: 6, border: '1px solid var(--border-subtle)' }}>
        <iframe
          title={`${tsCode} 东方财富分时图`}
          data-testid="eastmoney-intraday-frame"
          src={url}
          sandbox="allow-scripts allow-same-origin"
          referrerPolicy="no-referrer"
          onLoad={() => setStatus('opened')}
          onError={() => setStatus('error')}
          style={{ display: 'block', width: '100%', minWidth: 960, height: '100%', border: 0, background: '#fff' }}
        />
      </div>
    </div>
  )
}

const EastmoneyIntradayChart = ({ tsCode, height }: Props) => {
  const url = eastmoneyIntradayUrl(tsCode)
  const [modalOpen, setModalOpen] = useState(false)
  const [revision, setRevision] = useState(0)

  // Pool and stock-detail navigation listen on window. Keep modal arrow keys
  // from changing the selected stock behind the chart.
  useEffect(() => {
    if (!modalOpen) return
    const stopStockNavigation = (event: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'j', 'k'].includes(event.key)) event.stopPropagation()
    }
    document.addEventListener('keydown', stopStockNavigation, true)
    return () => document.removeEventListener('keydown', stopStockNavigation, true)
  }, [modalOpen])

  if (!url) {
    return <Alert type="info" showIcon title="该股票暂不支持东方财富分时图" description="目前支持带 .SH 或 .SZ 后缀的沪深股票，可切回 K线继续查看。" />
  }

  const toolbar = (inModal: boolean) => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>东方财富 · {tsCode} · 外部行情</span>
      <Space size={8}>
        <Button size="small" icon={<ReloadOutlined />} onClick={() => setRevision(value => value + 1)}>重新加载</Button>
        {!inModal && <Button size="small" icon={<ExpandOutlined />} onClick={() => setModalOpen(true)}>弹窗查看</Button>}
      </Space>
    </div>
  )

  return (
    <div>
      {toolbar(false)}
      {modalOpen ? (
        <div style={{ height, display: 'flex', justifyContent: 'center', alignItems: 'center', color: 'var(--text-muted)' }}>
          分时图已在弹窗中打开
        </div>
      ) : (
        <IntradayFrame key={`${url}:${revision}:inline`} url={url} tsCode={tsCode} height={height} />
      )}
      <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted)' }}>
        图表由东方财富提供；如遇空白或登录提示，可重新加载或弹窗查看。
      </div>
      <Modal
        title={`${tsCode} 分时图 · 东方财富`}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        footer={null}
        width="min(1440px, 96vw)"
        style={{ top: 20 }}
        destroyOnHidden
      >
        {modalOpen && (
          <>
            {toolbar(true)}
            <IntradayFrame key={`${url}:${revision}:modal`} url={url} tsCode={tsCode} height="max(320px, calc(100dvh - 180px))" />
          </>
        )}
      </Modal>
    </div>
  )
}

export default EastmoneyIntradayChart
