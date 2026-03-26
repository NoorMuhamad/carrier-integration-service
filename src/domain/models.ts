export interface Address {
  countryCode: string;
  postalCode: string;
  city: string;
  stateProvinceCode?: string;
  /**
   * Optional address lines. UPS expects `AddressLine` as an array.
   * Example: ["103 avenue des Champs-Elysees"]
   */
  addressLines?: string[];
}
  
  export interface Parcel {
  /** Weight in kilograms */
  weight: number;
  /** Dimensions in centimeters */
  length: number;
  width: number;
  height: number;
}
  
  export interface RateRequest {
    shipper: Address;
    recipient: Address;
    parcels: Parcel[];
    serviceCode?: string;
  }
  
  export interface RateQuote {
    carrier: string;
    service: string;
    amount: number;
    currency: string;
    estimatedDays?: number;
  }