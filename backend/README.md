# WinterAid backend
npm install
Local test: pip install "moto[server]"; python3 mock_server.py (terminal 1); node test.mjs (terminal 2, fresh server each run)
The mock server locks transactions because moto is not atomic under parallel load. Repeat the parallel test on real AWS.
Deploy: sam build && sam deploy --guided
