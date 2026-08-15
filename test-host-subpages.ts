async function main() {
  try {
    const res = await fetch('http://localhost:3001/api/hosts/management?status=any')
    const d = await res.json()
    if (!d.success || !d.data?.length) {
      console.log('No hosts found')
      return
    }
    const host = d.data[0]
    console.log('Host:', host.name, host.hostid)
    console.log('Management triggerCount:', host.triggerCount)

    const [itemsRes, triggersRes] = await Promise.all([
      fetch(`http://localhost:3001/api/hosts/${host.hostid}/items`),
      fetch(`http://localhost:3001/api/hosts/${host.hostid}/triggers`),
    ])
    const items = await itemsRes.json()
    const triggers = await triggersRes.json()
    console.log('Items:', items.success, items.data?.length)
    console.log('Triggers:', triggers.success, triggers.data?.length)
    if (triggers.data?.length > 0) {
      console.log('First trigger keys:', Object.keys(triggers.data[0]))
      console.log('First trigger sample:', JSON.stringify(triggers.data[0], null, 2).slice(0, 500))
    }
  } catch (err: unknown) {
    console.error('Test failed:', err instanceof Error ? err.message : String(err))
  }
}
main()
