// Optional direct CPU target. The CLI passes only validated numbers in host
// byte order. Labels, questions, source files and JSON stay in the frontend.
#include <stdio.h>
#include "core.c"

_Static_assert(sizeof(float)==4 && sizeof(int)==4 && sizeof(Row)==(T+2)*4,
               "Expected 32-bit float and int");
int main(void) {
    int header[6];
    if (fread(header,4,6,stdin)!=6 ||
        !configure(header[0], header[1], header[2], header[3], header[4])) return 1;
    int n = header[5];
    if (n < 0) {
        if (n < -T || fread(param,4,count,stdin)!=(unsigned)count ||
            fread(ids,4,-n,stdin)!=(unsigned)-n) return 1;
        int length = generate(-n);
        if (length < 1) return 1;
        return fwrite(&confidence,4,1,stdout)!=1 ||
               fwrite(ids-n,4,length,stdout)!=(unsigned)length;
    }
    int seed, epochs;
    float rate;
    if (n < 1 || n > N || !fread(&seed,4,1,stdin) || !fread(&epochs,4,1,stdin) ||
        !fread(&rate,4,1,stdin) || epochs < 1 || epochs > 200 ||
        fread(examples,sizeof(Row),n,stdin)!=(unsigned)n) return 1;
    initialize(seed);
    for (int i = 0; i < epochs; i++) {
        float factor = 2*(1-(float)i/epochs);
        float loss = epoch(n, rate*(factor < .12f ? .12f : factor > 1 ? 1 : factor));
        if (loss < 0 || !isfinite(loss)) return 1;
        if (i==0 || (i+1)%10==0 || i+1==epochs)
            fprintf(stderr,"Epoch %d/%d   training loss %.6f\n",i+1,epochs,loss);
        if (!fwrite(&loss,4,1,stdout)) return 1;
    }
    return fwrite(param,4,count,stdout)!=(unsigned)count;
}
