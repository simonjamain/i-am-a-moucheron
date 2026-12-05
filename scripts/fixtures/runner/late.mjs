// Exits 0 only after its promise settles; a runner that does not wait sees nothing.
await new Promise((resolve) => setTimeout(resolve, 200));
console.log('late output');
