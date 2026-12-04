/** Published pre-2.7.1 round fixtures use their original progression contract.
 * Every action still runs through the production engine, including migrations,
 * transactions and transport. Current-policy coverage lives in *v271 suites. */
export * from '../../game/engine.mjs';
import {createWorld as createCurrentWorld} from '../../game/engine.mjs';
export const createWorld=(options={})=>createCurrentWorld({...options,policyVersion:'2.5.2'});
