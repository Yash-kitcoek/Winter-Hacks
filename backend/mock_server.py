import threading
from moto.dynamodb.models import DynamoDBBackend as B
from moto.server import main
L=threading.Lock(); f=B.transact_write_items
def g(*a,**k):
    with L: return f(*a,**k)
B.transact_write_items=g
main(["-p","5055"])
