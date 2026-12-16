import {describe,expect,it} from 'vitest';
import {administrativePickupCode} from '../src/lib/administrative-delivery-qr';

describe('administrative pickup scanner',()=>{
 const token='ab'.repeat(24);
 const number='SOL-ADM-20261202080000-102FA9D3';
 const verify=`https://example.test/api/institutional-documents/verify/${token}`;
 const lookup=`https://example.test/api/institutional-documents/lookup/${number}`;

 it('accepts a complete seal with standard or keyboard-mapped separators',()=>{
  expect(administrativePickupCode(verify,number)).toBe(token);
  expect(administrativePickupCode(encodeURIComponent(verify),number)).toBe(token);
  expect(administrativePickupCode(`httpsÑ--example.test-api-institutional'documents-verify-${token}\r\n`,number)).toBe(token);
 });
 it('accepts both link and folio and preserves the stored folio spelling',()=>{
  expect(administrativePickupCode(lookup,number)).toBe(number);
  expect(administrativePickupCode(number.toLowerCase(),number)).toBe(number);
 });
 it('ignores incomplete reads',()=>{
  expect(administrativePickupCode(verify.slice(0,-1),number)).toBe('');
  expect(administrativePickupCode(lookup.slice(0,-1),number)).toBe('');
 });
});
