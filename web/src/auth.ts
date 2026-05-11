const KEY = 'scrollbase_api_key'

export function getApiKey(): string {
  return localStorage.getItem(KEY) ?? ''
}

export function setApiKey(key: string): void {
  localStorage.setItem(KEY, key)
}

export function clearApiKey(): void {
  localStorage.removeItem(KEY)
}
