/**
 * Non-secret configuration variables, resolved for the environment the function runs in.
 * Available on `req.configVars` in every server function. A variable with no value is absent.
 */
interface ConfigVars {
  /** Meta Pixel ID for the storefront (empty by default). Set in Admin > Storefront Content Settings. */
  META_PIXEL_ID?: string
  /** Meta Conversions API (CAPI) access token for server-side Purchase event tracking. */
  META_PIXEL_CAPI_TOKEN?: string
}
