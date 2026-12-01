import { test, expect, authenticate, STOCK_A, STOCK_B, chart, fulfillJson } from './support/fixtures'

const frameSelector = 'iframe[data-testid="eastmoney-intraday-frame"]'
const chartUrl = 'https://quote.eastmoney.com/basic/h5chart-iframe.html'

test.beforeEach(async ({ page }) => {
  await authenticate(page)
})

test('K线默认不加载外部行情，分时与弹窗切换保留K线设置且不新增窗口', async ({ page, context }) => {
  const requests: string[] = []
  await page.route(`${chartUrl}?**`, async route => {
    requests.push(route.request().url())
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<html><body>隔离分时图</body></html>' })
  })
  await page.goto(`/stocks/${STOCK_A}`)
  const kline = page.getByTestId('stock-kline-chart')
  await expect(kline.locator('canvas').first()).toBeVisible()
  await page.getByText('RSI', { exact: true }).click()
  await page.getByText('60日', { exact: true }).click()
  await expect(kline.locator('canvas').first()).toBeVisible()
  // Preserve the actual canvas node across switching, rather than accepting a new empty chart.
  const canvas = await kline.locator('canvas').first().elementHandle()
  await expect(page.locator(frameSelector)).toHaveCount(0)
  expect(requests).toEqual([])
  const tabCount = context.pages().length

  await page.getByText('分时（东方财富）', { exact: true }).click()
  const frame = page.locator(frameSelector)
  await expect(frame).toHaveCount(1)
  await expect(frame).toHaveAttribute('src', `${chartUrl}?code=000001&market=2&type=r`)
  await expect(page.frameLocator(frameSelector).getByText('隔离分时图')).toBeVisible()
  const sandbox = (await frame.getAttribute('sandbox'))?.split(/\s+/) || []
  expect(sandbox).toContain('allow-scripts')
  expect(sandbox).not.toContain('allow-popups')
  expect(sandbox).not.toContain('allow-top-navigation')
  await expect(kline).not.toBeVisible()

  await page.getByRole('button', { name: /弹窗查看$/ }).click()
  const modal = page.getByRole('dialog').filter({ has: page.locator(frameSelector) })
  await expect(modal).toBeVisible()
  await expect(modal.locator(frameSelector)).toHaveCount(1)
  await expect(page.locator(frameSelector)).toHaveCount(1)
  expect(context.pages()).toHaveLength(tabCount)
  await modal.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(modal).toHaveCount(0)
  await expect(frame).toHaveCount(1)

  const beforeReload = requests.length
  await page.getByRole('button', { name: /重新加载$/ }).click()
  await expect.poll(() => requests.length).toBeGreaterThan(beforeReload)
  await page.getByText('K线', { exact: true }).click()
  await expect(page.locator(frameSelector)).toHaveCount(0)
  await expect(kline.locator('canvas').first()).toBeVisible()
  expect(await canvas?.evaluate(node => node.isConnected)).toBe(true)
  await expect(page.getByRole('radio', { name: 'RSI', exact: true })).toBeChecked()
  await expect(page.getByRole('radio', { name: '60日', exact: true })).toBeChecked()
  expect(context.pages()).toHaveLength(tabCount)
})

test('观察池切股释放旧分时，弹窗键盘操作不会切换股票', async ({ page }) => {
  await page.route(`${chartUrl}?**`, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<html><body>隔离分时图</body></html>' }))
  await page.goto('/pools/pool-a')
  await expect(page.getByTestId('stock-kline-chart').locator('canvas').first()).toBeVisible()
  await page.getByText('分时（东方财富）', { exact: true }).click()
  await expect(page.locator(frameSelector)).toHaveAttribute('src', `${chartUrl}?code=000001&market=2&type=r`)
  await page.getByRole('button', { name: /弹窗查看$/ }).click()
  const modal = page.getByRole('dialog').filter({ has: page.locator(frameSelector) })
  await modal.getByRole('button', { name: 'Close', exact: true }).focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('j')
  await expect(modal.locator(frameSelector)).toHaveAttribute('src', `${chartUrl}?code=000001&market=2&type=r`)
  await modal.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByText('样本乙', { exact: true }).first().click()
  // Each newly selected stock starts at the existing K-line view.
  await expect(page.locator(frameSelector)).toHaveCount(0)
  await expect(page.getByTestId('stock-kline-chart').locator('canvas').first()).toBeVisible()
  await page.getByText('分时（东方财富）', { exact: true }).click()
  await expect(page.locator(frameSelector)).toHaveAttribute('src', `${chartUrl}?code=600000&market=1&type=r`)
  await expect(page.locator(frameSelector)).toHaveCount(1)
  await page.goto(`/stocks/${STOCK_A}`)
  await expect(page.locator(frameSelector)).toHaveCount(0)
})

test('本地K线为空仍可查看分时，未知交易所不会拼出错误行情', async ({ page }) => {
  await page.route(`${chartUrl}?**`, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<html><body>隔离分时图</body></html>' }))
  await page.route(`**/api/stocks/${STOCK_B}/chart?**`, route => fulfillJson(route, { ...chart(STOCK_B), quotes: [] }))
  await page.goto(`/stocks/${STOCK_B}`)
  await expect(page.getByText('K 线数据不足，请先同步该股票历史行情')).toBeVisible()
  await page.getByText('分时（东方财富）', { exact: true }).click()
  await expect(page.locator(frameSelector)).toHaveAttribute('src', `${chartUrl}?code=600000&market=1&type=r`)

  await page.goto('/stocks/920001.BJ')
  await page.getByText('分时（东方财富）', { exact: true }).click()
  await expect(page.locator(frameSelector)).toHaveCount(0)
  await expect(page.getByText(/暂不支持/)).toBeVisible()
})

test('分时页面迟迟未响应时可在当前页面重试并切回K线', async ({ page }) => {
  let requests = 0
  let release: () => void = () => {}
  const blocked = new Promise<void>(resolve => { release = resolve })
  await page.route(`${chartUrl}?**`, async route => {
    requests += 1
    if (requests === 1) await blocked
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<html><body>恢复后的分时图</body></html>' })
  })
  await page.goto(`/stocks/${STOCK_A}`)
  await expect(page.getByTestId('stock-kline-chart').locator('canvas').first()).toBeVisible()
  await page.clock.install()
  await page.getByText('分时（东方财富）', { exact: true }).click()
  await expect.poll(() => requests).toBe(1)
  await page.clock.fastForward(16000)
  await expect(page.getByText('分时页面打开较慢', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /重新加载$/ }).click()
  await expect(page.frameLocator(frameSelector).getByText('恢复后的分时图')).toBeVisible()
  release()
  await expect(page.getByText('分时页面打开较慢', { exact: true })).toHaveCount(0)
  await page.getByText('K线', { exact: true }).click()
  await expect(page.locator(frameSelector)).toHaveCount(0)
  await expect(page.getByTestId('stock-kline-chart').locator('canvas').first()).toBeVisible()
})

test('换周期响应在分时显示期间到达，切回K线仍能绘制', async ({ page }) => {
  await page.route(`${chartUrl}?**`, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<html><body>隔离分时图</body></html>' }))
  await page.goto(`/stocks/${STOCK_A}`)
  await expect(page.getByTestId('stock-kline-chart').locator('canvas').first()).toBeVisible()
  let release: () => void = () => {}
  const blocked = new Promise<void>(resolve => { release = resolve })
  await page.route(`**/api/stocks/${STOCK_A}/chart?**`, async route => {
    const url = new URL(route.request().url())
    if (url.searchParams.get('period') === '60') await blocked
    await fulfillJson(route, chart(STOCK_A))
  })
  await page.getByText('60日', { exact: true }).click()
  await expect(page.getByText('K 线加载中...', { exact: true })).toBeVisible()
  await page.getByText('分时（东方财富）', { exact: true }).click()
  await expect(page.frameLocator(frameSelector).getByText('隔离分时图')).toBeVisible()
  release()
  await expect(page.getByTestId('stock-kline-chart')).toBeAttached()
  await expect(page.getByTestId('stock-kline-chart').locator('canvas')).toHaveCount(0)
  await page.getByText('K线', { exact: true }).click()
  await expect(page.getByTestId('stock-kline-chart').locator('canvas').first()).toBeVisible()
  await expect(page.getByRole('radio', { name: '60日', exact: true })).toBeChecked()
  await expect(page.locator(frameSelector)).toHaveCount(0)
})
