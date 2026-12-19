import { amountMinor } from './core.mjs'
import { orderedTemplates } from './features.mjs'
import { directionLabel, t } from './i18n.mjs'
import { button, categoryArt, currencyOptions, escape, icoButton, option } from './ui.mjs'
import { displayMoney, masked } from './privacy.mjs'

// A short tap is handled by the normal add action. Keep long presses on the
// original button, even if the sheet opens beneath the user's finger.
export function bindTemplatePress(root, open) {
  const trigger = event => event.target.closest('.mobile-add, .desktop-add [data-action="add"]')
  let press, suppress
  function clear() {
    if (press) clearTimeout(press.timer)
    press = null
  }
  root.addEventListener('pointerdown', event => {
    clear()
    suppress = null
    const control = trigger(event)
    if (!control || !event.isPrimary || event.button !== 0) return
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, timer: setTimeout(() => {
      if (!control.isConnected) return clear()
      suppress = control
      clear()
      open()
    }, 450) }
  })
  root.addEventListener('pointermove', event => {
    if (event.pointerId === press?.id && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) clear()
  }, { passive: true })
  for (const type of ['pointerup', 'pointercancel', 'visibilitychange']) root.addEventListener(type, clear)
  root.addEventListener('contextmenu', event => {
    const control = trigger(event)
    if (!control) return
    event.preventDefault()
    clear()
    if (suppress !== control) open()
    suppress = control
  })
  root.addEventListener('click', event => {
    if (suppress && trigger(event) === suppress && event.detail) {
      event.preventDefault()
      event.stopImmediatePropagation()
      suppress = null
    }
  }, true)
}

export function createTemplates({ state, openDialog, openEntry, formError, saveFeature, deleteFeature, moveTemplate, reload,
  field, selectField, featureCategoryPicker, bookChoice, bookLabel, importCategoryLabel, amountText, submitButton, errorPlaceholder }) {
  const find = id => state.features.templates.find(item => item.id === id)
  const changed = () => formError(t('设置已变化，请返回后重试。'))
  function show({ manage } = {}) {
    const items = orderedTemplates(state.features.templates)
    const rows = items.map((item, index) => {
      const data = `data-value="${escape(item.id)}"`
      const category = state.categories.find(c => c.id === item.categoryId)
      const edit = t('编辑{0}', escape(item.name))
      const subtitle = [bookLabel(item.independent), importCategoryLabel(item.categoryId)].join(' · ')
      const move = (offset, title) => icoButton('move-template', 'down', t(title),
        `${data} data-offset="${offset}"${items[index + offset] ? '' : ' disabled'}`)
      return `<div class="template-row">
        <button type="button" class="template-pick" data-action="${manage ? 'edit-template' : 'use-template'}" ${data}>
          ${categoryArt(category?.icon ?? 'tag', 20, category?.name)}
          <span><strong>${escape(item.name)}</strong><small>${escape(subtitle)}</small></span>
          ${manage ? '' : `<b class="${item.direction === 'income' ? 'benefit' : ''}">${masked ? '' : item.direction === 'income' ? '+' : '−'}${displayMoney(item.minor, item.currency)}<small>${item.currency}</small></b>`}
        </button>
        ${manage ? move(-1, '上移') + move(1, '下移') : ''}${icoButton('edit-template', 'pencil', edit, data)}
      </div>`
    }).join('')
    const examples = [['food-1', '咖啡', 150], ['travel-0', '通勤', 420], ['food-0', '午餐', 800]]
    const starters = examples.map(([categoryId, name, minor]) =>
      button('edit-template', t(name), `data-example="${categoryId}" data-minor="${minor}" data-label="${t(name)}"`,
        state.categories.find(c => c.id === categoryId)?.icon ?? 'tag', 'subtle')).join('')
    openDialog(t('常用记账'), `<div class="template-sheet">
      <p class="fine">${t('长按「＋」打开常用记账。点选后预填今天的账单，保存才会入账。')}</p>
      ${rows || `<div class="template-starters"><h3>${t('从示例开始')}</h3><div>${starters}</div></div>`}
      <div class="form-footer">${items.length > 1 ? button('templates', t(manage ? '完成' : '排序'), manage ? '' : 'data-manage="yes"') : ''}
        ${button('edit-template', t('添加模板'), '', 'plus', 'primary')}</div></div>`)
  }

  function edit({ value, entry, example, minor, label }) {
    const previous = find(value)
    const source = state.entries.find(item => item.id === entry)
    if ((value && !previous) || (entry && !source)) return changed()
    const item = previous ?? source
    const currency = item?.currency ?? 'JPY'
    const direction = item?.direction ?? 'expense'
    const categoryId = item?.categoryId ?? state.categories.find(c => c.id === example && c.direction === 'expense')?.id
    const name = previous?.name ?? (source?.note || label || (source ? importCategoryLabel(categoryId) : '')).slice(0, 60)
    const amount = item?.minor ?? Number(minor)
    openDialog(t(previous ? '编辑模板' : '添加模板'), `<form id="template-form" class="form-grid" data-id="${escape(value)}">
      ${field(t('模板名称'), `<input name="title" maxlength="60" value="${escape(name)}" required>`)}
      <div class="form-pair">${field(t('金额'), `<input name="amount" inputmode="decimal" value="${amount ? amountText(amount, currency) : ''}" required maxlength="24">`)}
        ${selectField(t('币种'), 'currency', currencyOptions(currency))}</div>
      <div class="form-pair">${selectField(t('收支类型'), 'direction', ['expense','income'].map(key => option(key, directionLabel(key), direction)).join(''))}
        <div class="bill-book">${bookChoice(item ? Boolean(item.independent) : example ? false : state.independent)}</div></div>
      ${featureCategoryPicker(categoryId, true, direction)}
      ${field(t('备注'), `<input name="note" maxlength="500" value="${escape(item?.note ?? label)}" placeholder="${t('留空使用模板名称')}">`)}
      ${errorPlaceholder}<div class="form-footer">
        ${previous ? button('remove-template', t('删除'), `data-value="${escape(value)}"`, 'trash', 'danger leading') : ''}
        ${button('templates', t('返回'))}${submitButton(t('保存模板'))}</div></form>`)
  }
  async function submit(form) {
    const data = form.elements
    const previous = find(form.dataset.id)
    if (form.dataset.id && !previous) return changed()
    const name = data.namedItem('title').value.trim()
    const currency = data.currency.value
    const minor = amountMinor(data.amount.value, currency)
    if (!name || !(minor > 0)) return formError(t('请检查填写的名称、分类、金额和日期。'))
    const rank = previous?.rank ?? state.features.templates.reduce((n, item) => Math.max(n, item.rank + 1), 0)
    const item = { id: previous?.id ?? crypto.randomUUID(), name, currency, minor, rank,
      note: data.note.value.trim(), categoryId: data.category.value || null, direction: data.direction.value,
      independent: data.book.value === 'separate' }
    if (await saveFeature('templates', item, previous) !== 'saved') return changed()
    await reload()
    if (form.isConnected) show()
  }
  return { show, submit, actions: {
    templates: show, 'edit-template': edit,
    'use-template': ({ value }) => {
      const item = find(value)
      if (!item) return changed()
      openEntry(null, null, null, { ...item, note: item.note || item.name })
    },
    'move-template': async ({ value, offset }, control) => {
      control.disabled = true
      await moveTemplate(value, Number(offset))
      await reload()
      if (control.isConnected) show({ manage: true })
    },
    'remove-template': async ({ value }, control) => {
      if (!find(value) || !confirm(t('删除这个模板？已记流水会保留。'))) return
      await deleteFeature('templates', value)
      await reload()
      if (control.isConnected) show()
    }
  } }
}
