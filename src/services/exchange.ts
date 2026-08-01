import type { Currency, ExchangeRates } from '../types'

const fallback: ExchangeRates = { base:'EUR', rates:{ EUR:1,USD:1.138,GBP:.85635,CAD:1.6051,AUD:1.6397,CNY:7.7,HKD:8.9246,SGD:1.471,CHF:.9332,SEK:11.053,NOK:10.998,DKK:7.4748,BRL:6.434,JPY:168.1,AED:4.179 }, updatedAt:'2026-07-29T00:00:00.000Z', source:'Bundled latest-business-day ECB/Frankfurter reference snapshot', sourceUrl:'https://frankfurter.dev/', status:'fallback' }
const key='pathfinder.exchange-rates.v1'
export const frankfurterRatesUrl='https://api.frankfurter.dev/v1/latest?from=EUR&to=USD,GBP,CAD,AUD,CNY,HKD,SGD,CHF,SEK,NOK,DKK,BRL,JPY,AED'

export const loadRates = (): ExchangeRates => { try { const saved=localStorage.getItem(key); return saved ? { ...JSON.parse(saved), status:'cached' } : fallback } catch { return fallback } }
export const refreshRates = async (): Promise<ExchangeRates> => {
  try {
    const json = window.pathfinderDesktop ? await window.pathfinderDesktop.fetchRates() : await (async()=>{const response=await fetch(frankfurterRatesUrl);if(!response.ok)throw new Error('Rate source unavailable');return response.json() as Promise<{ date:string; rates:Record<Currency,number> }>})()
    const rates: ExchangeRates = { base:'EUR', rates:{...json.rates,EUR:1}, updatedAt:`${json.date}T00:00:00.000Z`, source:'Frankfurter public API · ECB reference rates', sourceUrl:'https://frankfurter.dev/', status:'live' }
    localStorage.setItem(key,JSON.stringify(rates)); return rates
  } catch { return loadRates() }
}
export const ratesAreStale = (rates: ExchangeRates, now = new Date()) => now.getTime() - new Date(rates.updatedAt).getTime() > 36 * 60 * 60 * 1000
export const convertMoney = (amount:number,from:Currency,to:Currency,rates:ExchangeRates) => from===to ? amount : (amount / rates.rates[from]) * rates.rates[to]
