const {test}=require('node:test'),assert=require('node:assert/strict');
const {spectrumLevel}=require('../src/spectrum.js');
test('ring stays still for silence and mirrors measured bass on either side',()=>{
 const data=new Uint8Array(1024);
 assert.equal(spectrumLevel(data,1,48000),0);
 data[3]=255;
 assert.equal(spectrumLevel(data,1,48000),1);
 assert.equal(spectrumLevel(data,127,48000),1);
 assert.equal(spectrumLevel(data,64,48000),0);
});
