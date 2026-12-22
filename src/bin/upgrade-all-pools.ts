/* eslint-disable no-console */
import path from 'path';
import algosdk, { assignGroupID, makePaymentTxnWithSuggestedParamsFromObject, Transaction } from 'algosdk';
import { TransactionSignerAccount } from '@algorandfoundation/algokit-utils/types/account';
import { AlgorandClient } from '@algorandfoundation/algokit-utils';
import { BiatecConfigProviderClient, BiatecConfigProviderFactory } from '../../contracts/clients/BiatecConfigProviderClient';
import { BiatecIdentityProviderClient, BiatecIdentityProviderFactory } from '../../contracts/clients/BiatecIdentityProviderClient';
import { BiatecPoolProviderClient, BiatecPoolProviderFactory } from '../../contracts/clients/BiatecPoolProviderClient';
import { BiatecClammPoolFactory } from '../../contracts/clients/BiatecClammPoolClient';
import { BiatecClammPoolClient } from '../../dist';
import getPools from '../biatecClamm/getPools';
import assertServicesPaused from '../common/assertServicesPaused';
import getContractVersion from '../common/getContractVersion';
import { getOnChainApprovalSha256, loadApprovalFromArc56, verifyDeployedApproval } from '../common/verifyApprovalProgram';

const biatecFee = BigInt(200_000_000);

// Read straight from the freshly built approval program instead of a hand-copied literal, so this script can
// never upgrade a pool to a version string that does not match the bytecode it just deployed.
const clammPoolVersion = getContractVersion(path.join(__dirname, '../../contracts/artifacts/BiatecClammPool.approval.teal'));

const algod = new algosdk.Algodv2(
  process.env.ALGOD_TOKEN ?? 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  process.env.ALGOD_SERVER ?? 'http://localhost',
  parseInt(process.env.ALGOD_PORT ?? '4001', 10)
);
const appBiatecConfigProvider = BigInt(process.env.appBiatecConfigProvider ?? '0');
const appBiatecIdentityProvider = BigInt(process.env.appBiatecIdentityProvider ?? '0');
const appBiatecPoolProvider = BigInt(process.env.appBiatecPoolProvider ?? '0');
const signers: algosdk.Account[] = [];
const accounts: string[] = [];
if (process.env.signer1) {
  if (algosdk.isValidAddress(process.env.signer1)) {
    accounts.push(process.env.signer1);
  } else {
    const acc = algosdk.mnemonicToSecretKey(process.env.signer1);
    signers.push(acc);
    accounts.push(acc.addr.toString());
  }
}
if (process.env.signer2) {
  if (algosdk.isValidAddress(process.env.signer2)) {
    accounts.push(process.env.signer2);
  } else {
    const acc = algosdk.mnemonicToSecretKey(process.env.signer2);
    signers.push(acc);
    accounts.push(acc.addr.toString());
  }
}

if (process.env.signer3) {
  if (algosdk.isValidAddress(process.env.signer3)) {
    accounts.push(process.env.signer3);
  } else {
    const acc = algosdk.mnemonicToSecretKey(process.env.signer3);
    signers.push(acc);
    accounts.push(acc.addr.toString());
  }
}
if (process.env.signer4) {
  if (algosdk.isValidAddress(process.env.signer4)) {
    accounts.push(process.env.signer4);
  } else {
    const acc = algosdk.mnemonicToSecretKey(process.env.signer4);
    signers.push(acc);
    accounts.push(acc.addr.toString());
  }
}
if (process.env.signer5) {
  if (algosdk.isValidAddress(process.env.signer5)) {
    accounts.push(process.env.signer5);
  } else {
    const acc = algosdk.mnemonicToSecretKey(process.env.signer5);
    signers.push(acc);
    accounts.push(acc.addr.toString());
  }
}
const deployerMsigParams: algosdk.MultisigMetadata = {
  addrs: accounts,
  threshold: parseInt(process.env.msigThreshold ?? '3', 10),
  version: 1,
};

const msigAddress = algosdk.multisigAddress(deployerMsigParams);
console.log('msigAddress', msigAddress.toString());

const signer: TransactionSignerAccount = {
  addr: msigAddress,
  // eslint-disable-next-line no-unused-vars
  signer: async (txnGroup: Transaction[], indexesToSign: number[]) => {
    return txnGroup.map((tx) => {
      // console.log('deployerMsigParams', deployerMsigParams);
      let msigObject = algosdk.createMultisigTransaction(tx, deployerMsigParams);
      // console.log('msigObject', msigObject);
      // eslint-disable-next-line no-restricted-syntax, no-shadow
      for (const signer of signers) {
        console.log(`signing ${tx.txID()} from ${signer.addr}`);
        msigObject = algosdk.appendSignMultisigTransaction(msigObject, deployerMsigParams, signer.sk).blob;
      }
      // console.log('decoded', algosdk.decodeSignedTransaction(msigObject).msig);
      return msigObject;
    });
  },
};
const algorand = AlgorandClient.fromConfig({
  algodConfig: {
    server: process.env.ALGOD_SERVER ?? '',
    port: parseInt(process.env.ALGOD_PORT ?? '443', 10),
    token: process.env.ALGOD_TOKEN ?? '',
  },
  indexerConfig: {
    server: process.env.INDEXER_SERVER ?? '',
    port: parseInt(process.env.INDEXER_PORT ?? '443', 10),
    token: process.env.INDEXER_TOKEN ?? '',
  },
});
const app = async () => {
  console.log(`${Date()} App started - Deployer: ${signer.addr}`);
  const t = true;
  if (t) {
    // return;
  }
  const pools = await getPools({ algod: algorand.client.algod, assetId: 0n, poolProviderAppId: appBiatecPoolProvider });
  console.log(`Found ${pools.length} pools`);

  const expectedApproval = loadApprovalFromArc56(path.join(__dirname, '../../contracts/artifacts/BiatecClammPool.arc56.json'));
  console.log('Approval program to be deployed sha256:', expectedApproval.sha256);

  await assertServicesPaused(algorand.client.algod, appBiatecConfigProvider);

  for (const pool of pools) {
    const currentSha256 = await getOnChainApprovalSha256(algorand.client.algod, BigInt(pool.appId));
    if (currentSha256 === expectedApproval.sha256) {
      console.log(`pool ${pool.appId} already runs approval program ${currentSha256}, skipping`);
      continue;
    }
    console.log(`upgrading pool`, pool.appId, 'to version', clammPoolVersion, 'on chain sha256', currentSha256);

    const poolClient = new BiatecClammPoolClient({
      appId: pool.appId,
      algorand,
      defaultSender: signer.addr,
      defaultSigner: signer.signer,
    });

    await poolClient.send.update.updateApplication({
      args: {
        appBiatecConfigProvider,
        newVersion: Buffer.from(clammPoolVersion, 'ascii'),
      },
    });

    await verifyDeployedApproval(algorand.client.algod, BigInt(pool.appId), expectedApproval);
  }
  console.log('Call reconcileLiquidity on every upgraded pool before the services are resumed');
  console.log(`${Date()} Deploy DONE`);
};

app();
